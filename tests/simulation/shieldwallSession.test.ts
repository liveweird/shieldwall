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
  createMeleeScenario,
  createShieldwallScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  segmentsWithinDistance,
  staticSweepIsClear,
  CHARACTER_RADIUS_METERS,
} from '../../packages/simulation/src/spatial.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'shieldwall-test';
const withdrawal: CommandOrder = {
  kind: 'move',
  destinationMeters: { x: 0, z: 3.5 },
  style: 'withdraw',
};
const formation: CommandOrder = {
  kind: 'form',
  formation: { filesPerRank: 4, facingRadians: Math.PI, stance: 'shieldwall' },
};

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

function peacefulScenario(): Scenario {
  const scenario = createShieldwallScenario();
  for (const group of scenario.groups) group.initialOrder = { kind: 'hold' };
  return scenario;
}

function observeGroup(observation: FactionObservation, groupId: string) {
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!group) throw new Error(`Missing group ${groupId}`);
  return group;
}

function members(observation: FactionObservation, groupId: string) {
  const group = observeGroup(observation, groupId);
  return observation.ownEntities.filter((entity) => group.memberIds.includes(entity.entityId));
}

function centroidZ(entities: readonly LivingEntity[]) {
  return entities.reduce((sum, entity) => sum + entity.positionMeters.z, 0) / entities.length;
}

function assertWithdrawalStep(
  before: readonly LivingEntity[],
  after: readonly LivingEntity[],
  scenario: Scenario,
) {
  for (const [index, entity] of after.entries()) {
    const previous = before[index];
    const distance = Math.hypot(
      entity.positionMeters.x - previous.positionMeters.x,
      entity.positionMeters.z - previous.positionMeters.z,
    );
    expect(distance).toBeLessThanOrEqual(
      characterReadiness(previous.equipment!, previous.condition!).movementSpeedMetersPerSecond /
        60 +
        1e-8,
    );
    expect(entity.facingRadians).toBe(previous.facingRadians);
    expect(
      staticSweepIsClear(
        { from: previous.positionMeters, to: entity.positionMeters },
        scenario.arenaBoundsMeters,
        scenario.obstacles ?? [],
      ),
    ).toBe(true);
  }
  for (let left = 0; left < after.length; left++)
    for (let right = left + 1; right < after.length; right++) {
      expect(
        segmentsWithinDistance(
          { from: before[left].positionMeters, to: after[left].positionMeters },
          { from: before[right].positionMeters, to: after[right].positionMeters },
          CHARACTER_RADIUS_METERS * 2,
        ),
      ).toBe(false);
    }
}

describe('S13 shieldwall orders', () => {
  it('initializes only validated authored formation and protects observed brace state', () => {
    const scenario = peacefulScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const hidden = new BattleSession(
      battleId,
      { ...scenario, contactPolicy: 'hidden' },
      createRapierSpatialQueries,
    );
    const legacy = new BattleSession(battleId, createMeleeScenario(), createRapierSpatialQueries);
    try {
      const observation = session.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(members(observation, 'reed-wall').every((member) => member.shieldBraced)).toBe(true);
      expect(
        members(observation, 'reed-reserve').every((member) => member.shieldBraced === false),
      ).toBe(true);
      expect(observation.enemyContacts.filter((contact) => contact.shieldBraced)).toHaveLength(8);
      expect(observation.enemyContacts[0]).not.toHaveProperty('condition');
      expect(hidden.observe('reed').enemyContacts).toEqual([]);
      expect(legacy.observe('reed').ownEntities[0]).not.toHaveProperty('shieldBraced');
      expect(
        legacy.submit('reed', command('reed-duelist', 'old-withdraw', withdrawal)),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(
        legacy.submit(
          'reed',
          command('reed-duelist', 'old-form', {
            kind: 'form',
            formation: { filesPerRank: 1, facingRadians: Math.PI, stance: 'shieldwall' },
          }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    } finally {
      session.dispose();
      hidden.dispose();
      legacy.dispose();
    }
    const wrongPosition = peacefulScenario();
    wrongPosition.entities[0].positionMeters.z += 0.1;
    expect(() => new BattleSession(battleId, wrongPosition, createRapierSpatialQueries)).toThrow(
      /initial formation must match/,
    );
    const authoredBrace = peacefulScenario();
    authoredBrace.entities[0].shieldBraced = true;
    expect(() => new BattleSession(battleId, authoredBrace, createRapierSpatialQueries)).toThrow(
      /shield bracing is derived/,
    );
  });

  it('validates explicit rank widths in initial formations', () => {
    const scenario = peacefulScenario();
    const wall = scenario.groups.find(({ groupId }) => groupId === 'reed-wall')!;
    const formation = { ...wall.initialFormation!, rankCount: 1 };
    wall.initialFormation = formation;
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      expect(observeGroup(session.observe('reed'), wall.groupId).formation).toEqual(formation);
    } finally {
      session.dispose();
    }

    wall.initialFormation = { ...formation, rankCount: 2 };
    expect(() => new BattleSession(battleId, scenario, createRapierSpatialQueries)).toThrow(
      /invalid initial formation ranks/,
    );
  });

  it('normalizes a three-member wedge after a casualty while preserving surviving positions', () => {
    const scenario = peacefulScenario();
    const reserve = scenario.groups.find(({ groupId }) => groupId === 'reed-reserve')!;
    const removed = reserve.memberIds.pop();
    scenario.entities = scenario.entities.filter(({ entityId }) => entityId !== removed);
    reserve.initialFormation = {
      filesPerRank: 2,
      rankCount: 2,
      facingRadians: Math.PI,
      shape: 'wedge',
    };
    const [front, left, right] = reserve.memberIds.map((id) =>
      scenario.entities.find(({ entityId }) => entityId === id)!,
    );
    front.positionMeters = { x: 6, y: 0, z: 2 };
    left.positionMeters = { x: 5.5, y: 0, z: 3 };
    right.positionMeters = { x: 6.5, y: 0, z: 3 };
    left.condition = {
      stamina: 1,
      wounds: [{ woundId: 'old-wound', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
      incapacitated: false,
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(1);
      const observation = session.observe('reed');
      const group = observeGroup(observation, reserve.groupId);
      expect(group.revision).toBe(2);
      expect(group.memberIds).toEqual([front.entityId, right.entityId]);
      expect(group.formation).toEqual({ filesPerRank: 2, rankCount: 1, facingRadians: Math.PI });
      expect(
        members(observation, reserve.groupId).map(({ positionMeters }) => positionMeters),
      ).toEqual([front.positionMeters, right.positionMeters]);
    } finally {
      session.dispose();
    }
  });

  it('forms a close shieldwall through checked movement and braces at completion', () => {
    const scenario = peacefulScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const first = session.observe('reed');
      expect(
        session.submit('reed', command('reed-reserve', 'form-reserve', formation)).status,
      ).toBe('accepted');
      session.advanceTicks(1);
      const moving = session.observe('reed');
      expect(observeGroup(moving, 'reed-reserve').movement?.phase).toBe('reforming');
      expect(members(moving, 'reed-reserve').every((member) => !member.shieldBraced)).toBe(true);
      expect(members(moving, 'reed-reserve')[0].positionMeters).not.toEqual(
        members(first, 'reed-reserve')[0].positionMeters,
      );
      session.advanceTicks(60);
      const settled = session.observe('reed');
      expect(observeGroup(settled, 'reed-reserve').movement?.status).toBe('arrived');
      const line = members(settled, 'reed-reserve').sort(
        (a, b) => a.positionMeters.x - b.positionMeters.x,
      );
      expect(line.every((member) => member.shieldBraced && member.facingRadians === Math.PI)).toBe(
        true,
      );
      for (let index = 1; index < line.length; index++)
        expect(line[index].positionMeters.x - line[index - 1].positionMeters.x).toBeCloseTo(
          0.75,
          8,
        );
    } finally {
      session.dispose();
    }
  });

  it('produces more connected strikes from a flank than a matched frontal approach', () => {
    function trial(seed: number, flank: boolean) {
      const base = peacefulScenario();
      const striker = structuredClone(base.entities[0]);
      striker.entityId = 'reed-striker';
      striker.positionMeters = flank ? { x: 2, y: 0, z: 0 } : { x: 0.75, y: 0, z: 1.25 };
      striker.facingRadians = flank ? 1.5 * Math.PI : Math.PI;
      const defenders = base.entities.filter((entity) => entity.factionId === 'hill').slice(0, 3);
      for (const [index, defender] of defenders.entries()) {
        defender.positionMeters = { x: (index - 1) * 0.75, y: 0, z: 0 };
        defender.facingRadians = 0;
      }
      const scenario: Scenario = {
        ...base,
        seed,
        entities: [striker, ...defenders],
        groups: [
          {
            groupId: 'reed-striker',
            factionId: 'reed',
            memberIds: [striker.entityId],
            initialOrder: { kind: 'engage' },
          },
          {
            groupId: 'hill-wall',
            factionId: 'hill',
            memberIds: defenders.map((member) => member.entityId),
            initialFormation: { filesPerRank: 3, facingRadians: 0, stance: 'shieldwall' },
          },
        ],
      };
      const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        session.advanceTicks(90);
        return session.observe('reed').meleeEvents ?? [];
      } finally {
        session.dispose();
      }
    }
    const seeds = Array.from({ length: 16 }, (_, index) => 12_500 + index);
    const front = seeds.flatMap((seed) => trial(seed, false));
    const flank = seeds.flatMap((seed) => trial(seed, true));
    expect(front.filter((event) => event.result === 'shield-block').length).toBeGreaterThan(
      flank.filter((event) => event.result === 'shield-block').length,
    );
    expect(flank.filter((event) => event.result === 'hit').length).toBeGreaterThan(
      front.filter((event) => event.result === 'hit').length,
    );
  });

  it('withdraws at half pace with the original bearing and guard while ordinary travel turns', () => {
    const scenario = peacefulScenario();
    const retreat = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    const travel = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const start = members(retreat.observe('reed'), 'reed-wall');
      retreat.submit('reed', command('reed-wall', 'withdraw', withdrawal));
      travel.submit(
        'reed',
        command('reed-wall', 'move', { kind: 'move', destinationMeters: { x: 0, z: 3.5 } }),
      );
      retreat.advanceTicks(1);
      travel.advanceTicks(1);
      let previous = members(retreat.observe('reed'), 'reed-wall');
      const ordinary = members(travel.observe('reed'), 'reed-wall');
      expect(centroidZ(previous) - centroidZ(start)).toBeCloseTo(
        (centroidZ(ordinary) - centroidZ(start)) / 2,
        8,
      );
      expect(ordinary.every((member) => member.facingRadians === 0 && !member.shieldBraced)).toBe(
        true,
      );
      expect(
        previous.every((member) => member.facingRadians === Math.PI && member.shieldBraced),
      ).toBe(true);
      assertWithdrawalStep(start, previous, scenario);
      for (let tick = 0; tick < 200; tick++) {
        retreat.advanceTicks(1);
        const observation = retreat.observe('reed');
        const after = members(observation, 'reed-wall');
        assertWithdrawalStep(previous, after, scenario);
        previous = after;
        if (observeGroup(observation, 'reed-wall').movement?.status === 'arrived') break;
      }
      expect(observeGroup(retreat.observe('reed'), 'reed-wall').movement?.status).toBe('arrived');
      expect(centroidZ(previous)).toBeCloseTo(3.5, 8);
      expect(
        previous.every((member) => member.shieldBraced && member.facingRadians === Math.PI),
      ).toBe(true);
    } finally {
      retreat.dispose();
      travel.dispose();
    }
  });

  it('cancels wind-up when withdrawing without clearing attack recovery or facing', () => {
    const scenario = createShieldwallScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', command('reed-wall', 'engage', { kind: 'engage' }));
      session.advanceTicks(1);
      const before = members(session.observe('reed'), 'reed-wall');
      expect(before.some((member) => member.meleeState?.phase === 'wind-up')).toBe(true);
      session.submit('reed', command('reed-wall', 'retreat', withdrawal));
      session.advanceTicks(1);
      const after = members(session.observe('reed'), 'reed-wall');
      for (const [index, member] of before.entries()) {
        if (member.meleeState?.phase !== 'wind-up') continue;
        expect(after[index].meleeState).toMatchObject({ phase: 'recovery', phaseStartedTick: 2 });
        expect(after[index].condition!.stamina).toBeLessThanOrEqual(member.condition!.stamina);
        expect(after[index].facingRadians).toBe(member.facingRadians);
      }
      session.advanceTicks(35);
      expect(
        session.observe('reed').meleeEvents?.some((event) => event.attackerId.startsWith('reed-')),
      ).toBe(false);
    } finally {
      session.dispose();
    }
  });

  it('preserves individual bearing and half pace even when a withdrawal interrupts formation', () => {
    const scenario = peacefulScenario();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', command('reed-reserve', 'reform', formation));
      session.advanceTicks(1);
      let before = members(session.observe('reed'), 'reed-reserve');
      expect(observeGroup(session.observe('reed'), 'reed-reserve').movement?.phase).toBe(
        'reforming',
      );
      session.submit(
        'reed',
        command('reed-reserve', 'interrupted-withdraw', {
          kind: 'move',
          destinationMeters: { x: 6, z: 6 },
          style: 'withdraw',
        }),
      );
      let sawReform = false;
      for (let tick = 0; tick < 240; tick++) {
        session.advanceTicks(1);
        const observation = session.observe('reed');
        const after = members(observation, 'reed-reserve');
        assertWithdrawalStep(before, after, scenario);
        const state = observeGroup(observation, 'reed-reserve').movement;
        if (state?.phase === 'reforming') {
          sawReform = true;
          expect(after.every((member) => !member.shieldBraced)).toBe(true);
        }
        before = after;
        if (state?.status === 'arrived') break;
      }
      expect(sawReform).toBe(true);
      expect(observeGroup(session.observe('reed'), 'reed-reserve').movement?.status).toBe(
        'arrived',
      );
      expect(centroidZ(before)).toBeCloseTo(6, 8);
    } finally {
      session.dispose();
    }
  });

  it('uses the single-file gate and friendly traffic coordination during protected withdrawal', () => {
    const scenario = peacefulScenario();
    scenario.contactPolicy = 'hidden';
    scenario.obstacles = [
      {
        obstacleId: 'west-wall',
        boundsMeters: { minX: -16, maxX: -0.95, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
      {
        obstacleId: 'east-wall',
        boundsMeters: { minX: 0.95, maxX: 16, minZ: -1, maxZ: 1 },
        heightMeters: 1.1,
      },
    ];
    for (const group of scenario.groups) {
      const members = group.memberIds.map((id) =>
        scenario.entities.find((entity) => entity.entityId === id)!,
      );
      const reed = group.factionId === 'reed';
      const wall = group.groupId.endsWith('wall');
      const z = reed ? (wall ? 6 : -6) : wall ? -11 : 11;
      const facing = z > 0 ? 0 : Math.PI;
      group.initialFormation = {
        filesPerRank: members.length,
        facingRadians: facing,
        stance: 'shieldwall',
      };
      for (const [index, entity] of members.entries()) {
        entity.positionMeters = { x: (index - (members.length - 1) / 2) * 0.75, y: 0, z };
        entity.facingRadians = facing;
      }
    }
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.submit(
        'reed',
        command('reed-wall', 'cross-south', {
          kind: 'move',
          destinationMeters: { x: 0, z: -6 },
          style: 'withdraw',
        }),
      );
      session.submit(
        'reed',
        command('reed-reserve', 'cross-north', {
          kind: 'move',
          destinationMeters: { x: 0, z: 6 },
          style: 'withdraw',
        }),
      );
      let before = session.observe('reed').ownEntities;
      let sawPassage = false;
      let sawOccupied = false;
      for (let tick = 0; tick < 2300; tick++) {
        session.advanceTicks(1);
        const observation = session.observe('reed');
        const after = observation.ownEntities;
        assertWithdrawalStep(before, after, scenario);
        for (const group of observation.ownGroups) {
          if (group.movement?.phase === 'traversing') sawPassage = true;
          if (group.movement?.reason === 'occupied') sawOccupied = true;
          if (group.movement?.phase)
            expect(
              members(observation, group.groupId).every((member) => !member.shieldBraced),
            ).toBe(true);
        }
        before = after;
        if (observation.ownGroups.every((group) => group.movement?.status === 'arrived')) break;
      }
      const final = session.observe('reed');
      expect(sawPassage).toBe(true);
      expect(sawOccupied).toBe(true);
      expect(final.ownGroups.map((group) => group.movement?.status)).toEqual([
        'arrived',
        'arrived',
      ]);
      expect(final.ownEntities.every((member) => member.shieldBraced)).toBe(true);
    } finally {
      session.dispose();
    }
  }, 15_000);

  it('retains the physical gap after a casualty and permits explicit formation away from the fallen warrior', () => {
    const scenario = peacefulScenario();
    const casualty = scenario.entities[3];
    casualty.condition = {
      stamina: 1,
      wounds: [{ woundId: 'old-wound', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
      incapacitated: false,
    };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(1);
      const initial = session.observe('reed');
      const wall = observeGroup(initial, 'reed-wall');
      expect(wall).toMatchObject({
        revision: 2,
        activeOrder: { kind: 'hold' },
        formation: { stance: 'shieldwall', filesPerRank: 7 },
      });
      const survivors = members(initial, 'reed-wall').sort(
        (a, b) => a.positionMeters.x - b.positionMeters.x,
      );
      expect(survivors.every((member) => member.shieldBraced)).toBe(true);
      expect(survivors[3].positionMeters.x - survivors[2].positionMeters.x).toBeCloseTo(1.5, 8);
      expect(
        initial.ownEntities.find((member) => member.entityId === casualty.entityId),
      ).toMatchObject({
        shieldBraced: false,
        positionMeters: casualty.positionMeters,
        condition: { incapacitated: true },
      });
      session.submit('reed', command('reed-wall', 'retreat', withdrawal, 2));
      session.advanceTicks(220);
      expect(observeGroup(session.observe('reed'), 'reed-wall').movement?.status).toBe('arrived');
      session.submit(
        'reed',
        command(
          'reed-wall',
          'close-gap',
          {
            kind: 'form',
            formation: { filesPerRank: 7, facingRadians: Math.PI, stance: 'shieldwall' },
          },
          2,
        ),
      );
      session.advanceTicks(120);
      const final = session.observe('reed');
      expect(observeGroup(final, 'reed-wall').movement?.status).toBe('arrived');
      const closed = members(final, 'reed-wall').sort(
        (a, b) => a.positionMeters.x - b.positionMeters.x,
      );
      for (let index = 1; index < closed.length; index++)
        expect(closed[index].positionMeters.x - closed[index - 1].positionMeters.x).toBeCloseTo(
          0.75,
          8,
        );
      expect(
        final.ownEntities.find((member) => member.entityId === casualty.entityId)?.positionMeters,
      ).toEqual(casualty.positionMeters);
    } finally {
      session.dispose();
    }
  });

  it.each([1, 2, 4] as const)('matches a worker and trace at equal ticks (%sx)', (rate) => {
    const scenario = createShieldwallScenario();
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
      worker.receive(request('withdraw', { kind: 'submit-command', command: move }), 0);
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
