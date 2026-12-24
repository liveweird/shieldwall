import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type Command,
  type CommandOrder,
  type FactionObservation,
  type LivingEntity,
  type Scenario,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  createMoraleScenario,
  createShieldwallScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const battleId = 'morale-test';
const withdrawal: CommandOrder = {
  kind: 'move',
  destinationMeters: { x: 0, z: 6.5 },
  style: 'withdraw',
};
const routerId = 'reed-wall-3';
const leaderId = 'reed-wall-5';

beforeAll(async () => {
  await initializeRapier();
});

function command(
  groupId: string,
  commandId: string,
  order: CommandOrder,
  groupRevision = 1,
): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision,
    order,
  };
}

function calmScenario(hidden = true): Scenario {
  const scenario = createMoraleScenario();
  if (hidden) scenario.contactPolicy = 'hidden';
  for (const group of scenario.groups) group.initialOrder = { kind: 'hold' };
  for (const entity of scenario.entities) entity.condition!.morale = 0.8;
  return scenario;
}

function group(observation: FactionObservation, groupId = 'reed-wall') {
  const found = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!found) throw new Error(`Missing group ${groupId}`);
  return found;
}

function warrior(observation: FactionObservation, id: string) {
  const found = observation.ownEntities.find((entity) => entity.entityId === id);
  if (!found) throw new Error(`Missing warrior ${id}`);
  return found;
}

function assertSafeTick(
  before: readonly LivingEntity[],
  after: readonly LivingEntity[],
  scenario: Scenario,
) {
  const sweeps = after.map((entity) => {
    const previous = before.find((candidate) => candidate.entityId === entity.entityId)!;
    const from = previous.positionMeters;
    const to = entity.positionMeters;
    const travel = Math.hypot(to.x - from.x, to.z - from.z);
    expect(travel).toBeLessThanOrEqual(
      previous.condition!.incapacitated
        ? 1e-8
        : characterReadiness(previous.equipment!, previous.condition!)
            .movementSpeedMetersPerSecond /
            30 +
            1e-8,
    );
    expect(
      staticSweepIsClear({ from, to }, scenario.arenaBoundsMeters, scenario.obstacles ?? []),
    ).toBe(true);
    return { from, to };
  });
  for (let left = 0; left < sweeps.length; left++)
    for (let right = left + 1; right < sweeps.length; right++) {
      expect(segmentsWithinDistance(sweeps[left], sweeps[right], CHARACTER_RADIUS_METERS * 2)).toBe(
        false,
      );
    }
}

function allWarriors(session: BattleSession) {
  return ['reed', 'hill'].flatMap((faction) => session.observe(faction).ownEntities);
}

describe('S14 authoritative morale and leadership', () => {
  it('derives leadership, participation and morale observations without leaking exact enemy condition', () => {
    const scenario = createMoraleScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const legacy = new BattleSession(
      battleId,
      createShieldwallScenario(),
      createRapierSpatialQueries,
    );
    try {
      const observed = session.observe('reed');
      expect(parseFactionObservation(observed)).toEqual(observed);
      expect(group(observed)).toMatchObject({ leaderEntityId: leaderId, revision: 1 });
      expect(group(observed).memberIds).toContain(routerId);
      expect(group(observed).movementMemberIds).toHaveLength(7);
      expect(group(observed).movementMemberIds).not.toContain(routerId);
      expect(warrior(observed, routerId)).toMatchObject({
        shieldBraced: false,
        condition: { morale: 0.18 },
        moraleState: { status: 'routing', changedTick: 0 },
      });
      expect(warrior(observed, leaderId)).toMatchObject({
        leadershipExpertise: 0.8,
        leadershipRoleId: 'norse-retinue-leader',
      });
      expect(observed.enemyContacts[0]).toHaveProperty('moraleStatus');
      expect(observed.enemyContacts[0]).not.toHaveProperty('leadershipExpertise');
      expect(observed.enemyContacts[0]).not.toHaveProperty('condition');
      expect(legacy.observe('reed').ownEntities[0]).not.toHaveProperty('moraleState');
      expect(
        legacy.submit('reed', command('reed-wall', 'legacy-rally', { kind: 'rally' })),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      session.dispose();
      legacy.dispose();
    }
    const authoredRuntime = createMoraleScenario();
    authoredRuntime.entities[0].moraleState = {
      status: 'steady',
      changedTick: 0,
      leaderInfluence: 0,
      support: 0,
    };
    expect(() => new BattleSession(battleId, authoredRuntime, createRapierSpatialQueries)).toThrow(
      /morale state is derived/,
    );
    const invalid = createMoraleScenario();
    delete invalid.entities[0].leadershipExpertise;
    expect(() => new BattleSession(battleId, invalid, createRapierSpatialQueries)).toThrow(
      /requires authored morale and leadership expertise/,
    );
  });

  it('lets a router flee independently while its command roster withdraws, preserving revision and movement limits', () => {
    const scenario = createMoraleScenario();
    for (const item of scenario.groups) item.initialOrder = { kind: 'hold' };
    scenario.entities.find((entity) => entity.entityId === 'reed-wall-4')!.condition!.morale = 0.8;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const initial = session.observe('reed');
      const participants = initial.ownEntities.filter((entity) =>
        group(initial).movementMemberIds?.includes(entity.entityId),
      );
      const target = {
        x:
          participants.reduce((sum, entity) => sum + entity.positionMeters.x, 0) /
          participants.length,
        z: 6.5,
      };
      const order: CommandOrder = { kind: 'move', destinationMeters: target, style: 'withdraw' };
      const preview = calculateRoutePreview(initial, 'reed-wall', target);
      expect(preview?.kind).toBe('formation');
      session.submit('reed', command('reed-wall', 'withdraw', order));
      let before = allWarriors(session);
      let routerExerted = false;
      for (let tick = 0; tick < 360; tick++) {
        session.advanceTicks(1);
        const after = allWarriors(session);
        assertSafeTick(before, after, scenario);
        const previousRouter = before.find((entity) => entity.entityId === routerId)!;
        const currentRouter = after.find((entity) => entity.entityId === routerId)!;
        if (currentRouter.condition!.stamina < previousRouter.condition!.stamina)
          routerExerted = true;
        before = after;
        if (group(session.observe('reed')).movement?.status === 'arrived') break;
      }
      const observed = session.observe('reed');
      const router = warrior(observed, routerId);
      const initialRouter = warrior(initial, routerId);
      expect(router.positionMeters.z).toBeGreaterThan(initialRouter.positionMeters.z + 4);
      expect(group(observed).memberIds).toContain(routerId);
      expect(group(observed).revision).toBe(1);
      expect(group(observed).movement?.status).toBe('arrived');
      expect(group(observed).activeOrder).toEqual(order);
      expect(routerExerted).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('routes around an obstacle and retained casualty through the shared spatial checks', () => {
    const base = calmScenario(false);
    const router = structuredClone(base.entities[0]);
    router.entityId = 'reed-router';
    router.positionMeters = { x: 0, y: 0, z: 0 };
    router.condition!.morale = 0.1;
    const fallen = structuredClone(base.entities[1]);
    fallen.entityId = 'reed-fallen';
    fallen.positionMeters = { x: 0, y: 0, z: 1.3 };
    fallen.condition!.incapacitated = true;
    const enemy = structuredClone(base.entities.find((entity) => entity.factionId === 'hill')!);
    enemy.entityId = 'hill-sentry';
    enemy.positionMeters = { x: 0, y: 0, z: -1.2 };
    const scenario: Scenario = {
      ...base,
      entities: [router, fallen, enemy],
      groups: [
        { groupId: 'reed-wall', factionId: 'reed', memberIds: [router.entityId] },
        { groupId: 'hill-wall', factionId: 'hill', memberIds: [enemy.entityId] },
      ],
      obstacles: [
        {
          obstacleId: 'wall',
          boundsMeters: { minX: -1, maxX: 1, minZ: 2, maxZ: 2.3 },
          heightMeters: 1.1,
        },
      ],
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      let before = allWarriors(session);
      for (let tick = 0; tick < 480; tick++) {
        session.advanceTicks(1);
        const after = allWarriors(session);
        assertSafeTick(before, after, scenario);
        before = after;
      }
      const observed = session.observe('reed');
      const escaped = warrior(observed, router.entityId);
      expect(
        Math.hypot(
          escaped.positionMeters.x - enemy.positionMeters.x,
          escaped.positionMeters.z - enemy.positionMeters.z,
        ),
      ).toBeGreaterThanOrEqual(6);
      expect(Math.abs(escaped.positionMeters.x)).toBeGreaterThan(0.5);
      expect(warrior(observed, fallen.entityId).positionMeters).toEqual(fallen.positionMeters);
      expect(group(observed).memberIds).toEqual([router.entityId]);
    } finally {
      session.dispose();
    }
  });

  it('rebuilds an active passage when panic removes a member from its movement roster', () => {
    const base = calmScenario(false);
    const line = base.entities.filter((entity) => entity.factionId === 'reed').slice(0, 4);
    for (const [index, entity] of line.entries()) {
      entity.positionMeters = { x: (index - 1.5) * 0.75, y: 0, z: 4 };
      entity.facingRadians = Math.PI;
      entity.leadershipExpertise = 0;
    }
    const weak = line[3];
    weak.condition!.morale = 0.205;
    const enemies = base.entities.filter((entity) => entity.factionId === 'hill').slice(0, 3);
    for (const [index, entity] of enemies.entries())
      entity.positionMeters = { x: 2.5 + index, y: 0, z: 3.5 };
    const scenario: Scenario = {
      ...base,
      entities: [...line, ...enemies],
      groups: [
        {
          groupId: 'reed-wall',
          factionId: 'reed',
          memberIds: line.map((entity) => entity.entityId),
          initialFormation: { filesPerRank: 4, facingRadians: Math.PI, stance: 'shieldwall' },
        },
        {
          groupId: 'hill-wall',
          factionId: 'hill',
          memberIds: enemies.map((entity) => entity.entityId),
        },
      ],
      obstacles: [
        {
          obstacleId: 'west',
          boundsMeters: { minX: -16, maxX: -0.75, minZ: -1, maxZ: 1 },
          heightMeters: 1.1,
        },
        {
          obstacleId: 'east',
          boundsMeters: { minX: 0.75, maxX: 16, minZ: -1, maxZ: 1 },
          heightMeters: 1.1,
        },
      ],
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const order: CommandOrder = { kind: 'move', destinationMeters: { x: 0, z: -5 } };
      session.submit('reed', command('reed-wall', 'cross', order));
      let before = allWarriors(session);
      let sawPassage = false;
      let sawPanic = false;
      for (let tick = 0; tick < 360; tick++) {
        session.advanceTicks(1);
        const after = allWarriors(session);
        assertSafeTick(before, after, scenario);
        before = after;
        const observed = session.observe('reed');
        const current = group(observed);
        if (!sawPanic && current.movement?.phase) sawPassage = true;
        if (warrior(observed, weak.entityId).moraleState?.status === 'routing') {
          sawPanic = true;
          expect(current.memberIds).toContain(weak.entityId);
          expect(current.movementMemberIds).not.toContain(weak.entityId);
          expect(current.activeOrder).toEqual(order);
          expect(current.revision).toBe(1);
        }
      }
      expect(sawPassage).toBe(true);
      expect(sawPanic).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('experienced local leadership speeds a checked formation change within physical budgets', () => {
    const leaderScenario = calmScenario();
    const unledScenario = structuredClone(leaderScenario);
    for (const entity of unledScenario.entities) {
      entity.leadershipExpertise = 0;
      delete entity.leadershipRoleId;
    }
    function measure(scenario: Scenario) {
      const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        session.submit(
          'reed',
          command('reed-reserve', 'form-column', {
            kind: 'form',
            formation: { filesPerRank: 1, facingRadians: Math.PI },
          }),
        );
        let before = allWarriors(session);
        for (let tick = 1; tick <= 240; tick++) {
          session.advanceTicks(1);
          const after = allWarriors(session);
          assertSafeTick(before, after, scenario);
          before = after;
          if (group(session.observe('reed'), 'reed-reserve').movement?.status === 'arrived')
            return tick;
        }
        throw new Error('Formation did not complete');
      } finally {
        session.dispose();
      }
    }
    const led = measure(leaderScenario);
    const unled = measure(unledScenario);
    expect(led).toBeLessThan(unled);
  });

  it('applies a local leader-loss shock exactly once and keeps casualties and morale data persistent', () => {
    const scenario = calmScenario();
    const leader = scenario.entities.find((entity) => entity.entityId === leaderId)!;
    leader.condition = {
      ...leader.condition!,
      wounds: [{ woundId: 'leader-bleed', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const before = session.observe('reed');
      expect(group(before).leaderEntityId).toBe(leaderId);
      session.advanceTicks(1);
      const first = session.observe('reed');
      expect(group(first)).toMatchObject({ revision: 2, activeOrder: { kind: 'hold' } });
      expect(group(first)).not.toHaveProperty('leaderEntityId');
      expect(group(first).memberIds).not.toContain(leaderId);
      expect(warrior(first, leaderId)).toMatchObject({
        condition: { incapacitated: true },
        positionMeters: leader.positionMeters,
      });
      const survivor = warrior(first, 'reed-wall-4');
      expect(survivor.condition!.morale).toBeLessThan(0.7);
      session.advanceTicks(1);
      const second = session.observe('reed');
      expect(warrior(second, survivor.entityId).condition!.morale).toBeGreaterThan(
        (survivor.condition!.morale ?? 0) - 0.01,
      );
      expect(warrior(second, leaderId).positionMeters).toEqual(leader.positionMeters);
    } finally {
      session.dispose();
    }
  });

  it('cancels a committed strike immediately when a neighbouring-group casualty shakes the attacker', () => {
    const scenario = calmScenario(false);
    const attacker = scenario.entities.find((entity) => entity.entityId === 'reed-wall-8')!;
    attacker.condition!.morale = 0.46;
    const casualty = scenario.entities.find((entity) => entity.entityId === 'reed-reserve-2')!;
    casualty.condition = {
      ...casualty.condition!,
      wounds: [{ woundId: 'imminent-bleed', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41994,
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', command('reed-wall', 'engage', { kind: 'engage' }));
      session.advanceTicks(1);
      expect(warrior(session.observe('reed'), attacker.entityId).meleeState?.phase).toBe('wind-up');
      session.advanceTicks(1);
      const observed = session.observe('reed');
      expect(warrior(observed, attacker.entityId)).toMatchObject({
        moraleState: { status: 'shaken', changedTick: 2 },
        meleeState: { phase: 'recovery', phaseStartedTick: 2 },
      });
      expect(group(observed)).toMatchObject({ revision: 1, activeOrder: { kind: 'engage' } });
      expect(warrior(observed, casualty.entityId).condition!.incapacitated).toBe(true);
      session.advanceTicks(30);
      expect(
        session
          .observe('reed')
          .meleeEvents?.some((event) => event.attackerId === attacker.entityId),
      ).toBe(false);
    } finally {
      session.dispose();
    }
  });

  it('invalidates an active friendly gate reservation when panic changes its ordered movement roster', () => {
    const scenario = calmScenario();
    scenario.obstacles = [
      {
        obstacleId: 'west',
        boundsMeters: { minX: -16, maxX: -0.95, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
      {
        obstacleId: 'east',
        boundsMeters: { minX: 0.95, maxX: 16, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
    ];
    for (const item of scenario.groups) {
      const members = item.memberIds.map((id) =>
        scenario.entities.find((entity) => entity.entityId === id)!,
      );
      const reed = item.factionId === 'reed';
      const wall = item.groupId.endsWith('wall');
      const z = reed ? (wall ? 6 : -6) : wall ? -11 : 11;
      const facing = z > 0 ? 0 : Math.PI;
      item.initialFormation = {
        filesPerRank: members.length,
        facingRadians: facing,
        stance: 'shieldwall',
      };
      for (const [index, entity] of members.entries()) {
        entity.positionMeters = { x: (index - (members.length - 1) / 2) * 0.75, y: 0, z };
        entity.facingRadians = facing;
      }
    }
    const weak = scenario.entities.find((entity) => entity.entityId === 'reed-wall-8')!;
    weak.condition!.morale = 0.21;
    const casualty = structuredClone(scenario.entities[0]);
    casualty.entityId = 'reed-sentry';
    casualty.positionMeters = { x: 3.8, y: 0, z: 6 };
    casualty.condition = {
      ...casualty.condition!,
      wounds: [{ woundId: 'delayed-bleed', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.4195,
    };
    scenario.entities.push(casualty);
    scenario.groups.push({
      groupId: 'reed-sentry',
      factionId: 'reed',
      memberIds: [casualty.entityId],
    });
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const south: CommandOrder = {
        kind: 'move',
        destinationMeters: { x: 0, z: -6 },
        style: 'withdraw',
      };
      session.submit('reed', command('reed-wall', 'south', south));
      session.submit(
        'reed',
        command('reed-reserve', 'north', {
          kind: 'move',
          destinationMeters: { x: 0, z: 6 },
          style: 'withdraw',
        }),
      );
      let before = allWarriors(session);
      let sawWait = false;
      let sawPanic = false;
      for (let tick = 0; tick < 260; tick++) {
        session.advanceTicks(1);
        const after = allWarriors(session);
        assertSafeTick(before, after, scenario);
        before = after;
        const observed = session.observe('reed');
        if (!sawPanic)
          sawWait ||= observed.ownGroups.some((item) => item.movement?.reason === 'occupied');
        if (warrior(observed, weak.entityId).moraleState?.status === 'routing') {
          sawPanic = true;
          expect(group(observed)).toMatchObject({ revision: 1, activeOrder: south });
          expect(group(observed).memberIds).toContain(weak.entityId);
          expect(group(observed).movementMemberIds).not.toContain(weak.entityId);
        }
      }
      expect(sawWait).toBe(true);
      expect(sawPanic).toBe(true);
      expect(warrior(session.observe('reed'), casualty.entityId).condition!.incapacitated).toBe(
        true,
      );
    } finally {
      session.dispose();
    }
  });

  it('rallies in perceived safety over time rather than forcing routers into formation', () => {
    const scenario = calmScenario();
    const router = scenario.entities.find((entity) => entity.entityId === routerId)!;
    router.condition!.morale = 0.18;
    const rallied = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const unaided = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      rallied.submit('reed', command('reed-wall', 'rally', { kind: 'rally' }));
      rallied.advanceTicks(1);
      const start = rallied.observe('reed');
      expect(warrior(start, routerId).moraleState?.status).toBe('routing');
      expect(warrior(start, routerId).condition!.morale).toBeLessThan(0.2);
      expect(group(start).movementMemberIds).not.toContain(routerId);
      rallied.advanceTicks(300);
      unaided.advanceTicks(301);
      expect(warrior(rallied.observe('reed'), routerId).condition!.morale).toBeGreaterThan(
        warrior(unaided.observe('reed'), routerId).condition!.morale!,
      );
      let sawRecovering = false;
      for (let step = 0; step < 1500; step++) {
        rallied.advanceTicks(1);
        const current = rallied.observe('reed');
        const state = warrior(current, routerId).moraleState?.status;
        if (state === 'recovering') {
          sawRecovering = true;
          expect(group(current).movementMemberIds).not.toContain(routerId);
        }
        if (state === 'steady') break;
      }
      const recovered = rallied.observe('reed');
      expect(
        sawRecovering ||
          warrior(rallied.observe('reed'), routerId).moraleState?.status === 'steady',
      ).toBe(true);
      expect(warrior(recovered, routerId).moraleState?.status).toBe('steady');
      expect(group(recovered).movementMemberIds).toContain(routerId);
      expect(group(recovered).revision).toBe(1);
      expect(warrior(recovered, routerId).positionMeters).toEqual(router.positionMeters);
    } finally {
      rallied.dispose();
      unaided.dispose();
    }
  });

  it('conserves a routing character and its morale across split and merge', () => {
    const scenario = calmScenario();
    scenario.entities.find((entity) => entity.entityId === routerId)!.condition!.morale = 0.15;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const initial = session.observe('reed');
      const detachedId = `${initial.groupCreationPrefix}router`;
      session.submit(
        'reed',
        command('reed-wall', 'split', {
          kind: 'split',
          newGroupId: detachedId,
          memberIds: [routerId],
        }),
      );
      session.advanceTicks(1);
      const detached = session.observe('reed');
      expect(group(detached, detachedId)).toMatchObject({
        memberIds: [routerId],
        movementMemberIds: [],
        movement: { status: 'blocked', reason: 'morale' },
      });
      expect(warrior(detached, routerId).moraleState).toMatchObject({
        status: 'routing',
        changedTick: 0,
      });
      session.submit(
        'reed',
        command(
          'reed-wall',
          'merge',
          { kind: 'merge', sourceGroupId: detachedId, sourceGroupRevision: 1 },
          2,
        ),
      );
      session.advanceTicks(1);
      const merged = session.observe('reed');
      expect(group(merged).memberIds).toContain(routerId);
      expect(group(merged).movementMemberIds).not.toContain(routerId);
      expect(group(merged).revision).toBe(3);
      expect(warrior(merged, routerId).moraleState).toMatchObject({
        status: 'routing',
        changedTick: 0,
      });
      expect(warrior(merged, routerId).condition!.morale).toBeGreaterThanOrEqual(0.15);
      expect(warrior(merged, routerId).condition!.morale).toBeLessThan(0.2);
    } finally {
      session.dispose();
    }
  });

  it('does not use hidden enemy locations for morale or escape decisions', () => {
    const firstScenario = calmScenario();
    firstScenario.entities.find((entity) => entity.entityId === routerId)!.condition!.morale = 0.18;
    const secondScenario = structuredClone(firstScenario);
    for (const entity of secondScenario.entities.filter(
      (candidate) => candidate.factionId === 'hill',
    ))
      entity.positionMeters.z -= 5;
    const first = new BattleSession(battleId, firstScenario, createRapierSpatialQueries);
    const second = new BattleSession(battleId, secondScenario, createRapierSpatialQueries);
    try {
      first.advanceTicks(300);
      second.advanceTicks(300);
      expect(first.observe('reed')).toEqual(second.observe('reed'));
      expect(first.observe('reed').meleeEvents).toEqual([]);
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it.each([1, 2, 4] as const)('matches a worker and trace at equal ticks (%sx)', (rate) => {
    const scenario = createMoraleScenario();
    const direct = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const responses: WorkerResponse[] = [];
    const worker = new WorkerSession(
      (message) => responses.push(message),
      createRapierSpatialQueries,
    );
    const request = (requestId: string, payload: unknown) => ({
      schemaVersion: 1,
      messageKind: 'request',
      requestId,
      payload,
    });
    const move = command('reed-wall', 'withdraw', withdrawal);
    try {
      worker.receive(
        request('ready', {
          kind: 'initialize',
          battleId,
          scenario,
          playerFactionId: 'reed',
          initialRate: rate,
        }),
        0,
      );
      worker.receive(request('move', { kind: 'submit-command', command: move }), 0);
      direct.submit('reed', move);
      direct.advanceTicks(120);
      for (let ms = 5; ms <= 4000 / rate; ms += 5) worker.pulse(ms);
      worker.receive(request('observe', { kind: 'observe' }), 4000 / rate);
      const frame = responses.at(-1)?.payload;
      expect(frame?.kind).toBe('frame');
      if (frame?.kind !== 'frame') throw new Error('Expected worker frame.');
      expect(frame.observation).toEqual(direct.observe('reed'));
      const trace = direct.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      worker.dispose();
      direct.dispose();
    }
  });
});
