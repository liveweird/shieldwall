import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseWorkerResponse,
  type Command,
  type Scenario,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import {
  createRangedScenario,
  createRangedSkirmishScenario,
  createSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'ranged-test';
const shoot: Command = {
  schemaVersion: 1,
  battleId,
  commandId: 'shoot-1',
  issuerFactionId: 'reed',
  groupId: 'reed-archers',
  groupRevision: 1,
  order: { kind: 'shoot' },
};

beforeAll(async () => {
  await initializeRapier();
});
function session(scenario = createRangedScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}
function archer(battle: BattleSession) {
  return battle.observe('reed').ownEntities.find(({ entityId }) => entityId === 'reed-archer-1')!;
}
function arrowsRemaining(battle: BattleSession) {
  return battle
    .observe('reed')
    .ownEntities.reduce((sum, entity) => sum + (entity.ammunition?.arrowsRemaining ?? 0), 0);
}
function advanceToRelease(battle: BattleSession) {
  for (
    let step = 0;
    step < 180 && !battle.observe('reed').rangedEvents?.some(({ kind }) => kind === 'release');
    step += 1
  )
    battle.advanceTicks(1);
  expect(battle.observe('reed').rangedEvents?.some(({ kind }) => kind === 'release')).toBe(true);
}
function workerHarness() {
  const responses: WorkerResponse[] = [];
  const worker = new WorkerSession(
    (value) => responses.push(parseWorkerResponse(value)),
    createRapierSpatialQueries,
  );
  let counter = 0;
  function send(payload: WorkerRequestPayload, now = 0) {
    const requestId = `r-${++counter}`;
    worker.receive({ schemaVersion: 1, messageKind: 'request', requestId, payload }, now);
    return responses.find((response) => response.requestId === requestId)?.payload;
  }
  return { worker, send, responses };
}

function closeFixture(friendlyInterception = false): Scenario {
  const scenario = createRangedScenario();
  const shooter = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === 'reed-archer-1')!,
  );
  const target = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === 'hill-target-1')!,
  );
  const second = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === 'hill-target-2')!,
  );
  shooter.positionMeters = { x: 0, y: 0, z: 8 };
  target.positionMeters = { x: 0, y: 0, z: 0 };
  second.positionMeters = { x: 1, y: 0, z: 0 };
  target.facingRadians = Math.PI;
  second.facingRadians = Math.PI;
  scenario.entities = [shooter, target, second];
  scenario.groups = [
    { groupId: 'reed-archers', factionId: 'reed', memberIds: [shooter.entityId] },
    { groupId: 'hill-targets', factionId: 'hill', memberIds: [target.entityId, second.entityId] },
  ];
  if (friendlyInterception) {
    const friend = structuredClone(second);
    friend.entityId = 'reed-friend';
    friend.factionId = 'reed';
    friend.positionMeters = { x: 0, y: 0, z: 4 };
    scenario.entities.push(friend);
    scenario.groups.push({
      groupId: 'reed-friends',
      factionId: 'reed',
      memberIds: [friend.entityId],
    });
  } else {
    target.condition!.wounds = [
      { woundId: 'prior-arm-l', region: 'left-arm', kind: 'cut', severity: 0.42 },
      { woundId: 'prior-arm-r', region: 'right-arm', kind: 'cut', severity: 0.41 },
      { woundId: 'prior-leg-l', region: 'left-leg', kind: 'cut', severity: 0.41 },
      { woundId: 'prior-leg-r', region: 'right-leg', kind: 'cut', severity: 0.41 },
    ];
  }
  return scenario;
}

describe('S16 ranged session and observation boundaries', () => {
  it('gates authored ranged data, charges validated quivers and keeps enemy counts private', () => {
    const scenario = createRangedScenario();
    const battle = session(scenario);
    try {
      const own = battle.observe('reed');
      expect(parseFactionObservation(own)).toEqual(own);
      expect(own.ownEntities[0]).toMatchObject({
        ammunition: { arrowsRemaining: 3 },
        weaponState: { mode: 'melee' },
        rangedState: { phase: 'ready' },
      });
      expect(own.projectiles).toEqual([]);
      expect(own.rangedEvents).toEqual([]);
      expect(battle.observe('hill').enemyContacts[0]).toMatchObject({
        equipment: { ranged: scenario.entities[0].equipment!.ranged },
        weaponState: { mode: 'melee' },
      });
      expect(battle.observe('hill').enemyContacts[0]).not.toHaveProperty('ammunition');
    } finally {
      battle.dispose();
    }
    const old = createSkirmishScenario();
    const older = session(old);
    try {
      expect(older.submit('reed', { ...shoot, groupId: 'reed-wall' })).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(older.observe('reed')).not.toHaveProperty('projectiles');
    } finally {
      older.dispose();
    }
    for (const invalid of [
      { ...createRangedScenario(), rulesetId: old.rulesetId },
      (() => {
        const s = createRangedScenario();
        s.entities[0].ammunition = { arrowsRemaining: 25 };
        return s;
      })(),
      (() => {
        const s = createRangedScenario();
        delete s.entities[0].ammunition;
        return s;
      })(),
      (() => {
        const s = createRangedScenario();
        s.entities[0].rangedState = { phase: 'ready', phaseStartedTick: 0 };
        return s;
      })(),
    ])
      expect(() => session(invalid)).toThrow();
  });

  it('switches, draws, releases exactly once and exhausts finite quivers in the real tick loop', () => {
    const battle = session();
    try {
      expect(battle.submit('reed', shoot)).toMatchObject({ status: 'accepted', executeTick: 1 });
      expect(battle.submit('reed', shoot)).toMatchObject({ status: 'accepted', executeTick: 1 });
      expect(arrowsRemaining(battle)).toBe(12);
      battle.advanceTicks(1);
      expect(archer(battle).weaponState).toMatchObject({ mode: 'switching', phaseEndsTick: 31 });
      battle.advanceTicks(30);
      expect(archer(battle)).toMatchObject({
        weaponState: { mode: 'bow' },
        rangedState: { phase: 'drawing' },
      });
      expect(arrowsRemaining(battle)).toBe(12);
      const draw = archer(battle).rangedState!;
      if (draw.phase !== 'drawing') throw new Error('Expected drawing phase');
      battle.advanceTicks(draw.phaseEndsTick - battle.tick);
      const aim = archer(battle).rangedState!;
      if (aim.phase !== 'aiming') throw new Error('Expected aiming phase');
      battle.advanceTicks(aim.phaseEndsTick - battle.tick - 1);
      expect(arrowsRemaining(battle)).toBe(12);
      battle.advanceTicks(1);
      expect(arrowsRemaining(battle)).toBe(8);
      const release = parseFactionObservation(battle.observe('reed'));
      expect(release.projectiles).toHaveLength(4);
      expect(release.rangedEvents!.filter(({ kind }) => kind === 'release')).toHaveLength(4);
      battle.advanceTicks(1);
      expect(battle.observe('reed').projectiles![0].positionMeters).not.toEqual(
        release.projectiles![0].positionMeters,
      );
      const midFlight = parseReplayTrace(battle.exportTrace());
      const replayed = replayTrace(midFlight, createRapierSpatialQueries);
      expect(replayed.exportTrace()).toEqual(midFlight);
      replayed.dispose();
      battle.advanceTicks(500);
      expect(arrowsRemaining(battle)).toBe(0);
      const final = battle.observe('reed');
      expect(final.ownEntities.every((entity) => entity.weaponState?.mode === 'melee')).toBe(true);
      const releases = final.rangedEvents!.filter(({ kind }) => kind === 'release');
      expect(releases).toHaveLength(12);
      expect(new Set(releases.map(({ projectileId }) => projectileId)).size).toBe(12);
      expect(final.projectiles).toEqual([]);
      expect(final.rangedEvents!.filter(({ kind }) => kind === 'impact')).toHaveLength(12);
    } finally {
      battle.dispose();
    }
  });

  it('cancels a draw without consuming ammunition and preserves an already released flight', () => {
    const battle = session();
    try {
      battle.submit('reed', shoot);
      battle.advanceTicks(31);
      expect(archer(battle).rangedState?.phase).toBe('drawing');
      battle.submit('reed', { ...shoot, commandId: 'hold-1', order: { kind: 'hold' } });
      battle.advanceTicks(1);
      expect(archer(battle).rangedState?.phase).toBe('recovery');
      expect(arrowsRemaining(battle)).toBe(12);
      battle.advanceTicks(40);
      expect(battle.observe('reed').rangedEvents).toEqual([]);
      battle.submit('reed', { ...shoot, commandId: 'shoot-2' });
      advanceToRelease(battle);
      const released = battle.observe('reed');
      expect(released.projectiles!.length).toBeGreaterThan(0);
      battle.submit('reed', { ...shoot, commandId: 'hold-2', order: { kind: 'hold' } });
      battle.advanceTicks(1);
      expect(battle.observe('reed').projectiles![0].positionMeters).not.toEqual(
        released.projectiles![0].positionMeters,
      );
      battle.advanceTicks(100);
      expect(arrowsRemaining(battle)).toBe(8);
      expect(battle.observe('reed').rangedEvents!.some(({ kind }) => kind === 'impact')).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('applies arrow casualties through the shared wound, group revision and morale lifecycle', () => {
    const battle = session(closeFixture());
    try {
      battle.submit('reed', shoot);
      advanceToRelease(battle);
      battle.advanceTicks(20);
      const hill = battle.observe('hill');
      const casualty = hill.ownEntities.find(({ entityId }) => entityId === 'hill-target-1')!;
      expect(casualty.condition?.incapacitated).toBe(true);
      expect(casualty.condition!.wounds.some(({ woundId }) => woundId.startsWith('arrow-'))).toBe(
        true,
      );
      expect(hill.ownGroups[0]).toMatchObject({ revision: 2, memberIds: ['hill-target-2'] });
      expect(
        hill.ownEntities.find(({ entityId }) => entityId === 'hill-target-2')?.condition?.morale,
      ).toBeLessThan(0.9);
    } finally {
      battle.dispose();
    }
  });

  it('physically wounds an intervening friendly and leaves the intended enemy untouched', () => {
    const battle = session(closeFixture(true));
    try {
      battle.submit('reed', shoot);
      advanceToRelease(battle);
      battle.advanceTicks(12);
      const own = battle.observe('reed');
      expect(
        own.ownEntities.find(({ entityId }) => entityId === 'reed-friend')?.condition?.wounds
          .length,
      ).toBeGreaterThan(0);
      expect(own.rangedEvents).toContainEqual(
        expect.objectContaining({
          result: 'body-hit',
          targetId: 'reed-friend',
          friendlyFire: true,
        }),
      );
      expect(
        battle.observe('hill').ownEntities.every((entity) => entity.condition!.wounds.length === 0),
      ).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('prevents a due release when existing bleeding incapacitates the archer first', () => {
    const scenario = createRangedScenario();
    const casualty = scenario.entities[0];
    casualty.condition!.wounds = [
      { woundId: 'old-leg-cut', region: 'left-leg', kind: 'cut', severity: 0.6 },
    ];
    // At full bow control, the first intended release is at tick 91.
    casualty.condition!.bloodLossFraction = 0.42 - 0.00009 * 0.6 * 90.5;
    const battle = session(scenario);
    try {
      battle.submit('reed', shoot);
      battle.advanceTicks(91);
      const observed = archer(battle);
      expect(observed.condition?.incapacitated).toBe(true);
      expect(observed.rangedState?.phase).toBe('incapacitated');
      expect(observed.ammunition?.arrowsRemaining).toBe(3);
      expect(
        battle
          .observe('reed')
          .rangedEvents!.filter(
            (event) => event.kind === 'release' && event.shooterId === casualty.entityId,
          ),
      ).toHaveLength(0);
      expect(battle.observe('reed').ownGroups[0].revision).toBe(2);
    } finally {
      battle.dispose();
    }
  });

  it('does not acquire or expose hidden enemies, their arrows or ranged events', () => {
    const hidden = createRangedScenario();
    hidden.contactPolicy = 'hidden';
    const altered = structuredClone(hidden);
    for (const entity of altered.entities.filter(({ factionId }) => factionId === 'hill'))
      entity.positionMeters.z -= 5;
    const first = session(hidden);
    const second = session(altered);
    try {
      first.submit('reed', shoot);
      second.submit('reed', shoot);
      first.advanceTicks(240);
      second.advanceTicks(240);
      expect(first.observe('reed')).toEqual(second.observe('reed'));
      expect(arrowsRemaining(first)).toBe(12);
      expect(first.observe('reed')).toMatchObject({
        enemyContacts: [],
        projectiles: [],
        rangedEvents: [],
      });
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it('commands the CPU bow reserve through ordinary orders with no enemy ammunition disclosure', () => {
    const battle = session(createRangedSkirmishScenario());
    try {
      battle.advanceTicks(450);
      const cpuShots = battle
        .exportTrace()
        .commands.filter((item) => item.origin === 'ai' && item.command.order.kind === 'shoot');
      expect(cpuShots.length).toBeGreaterThan(0);
      expect(cpuShots.every((item) => item.outcome.status === 'executed')).toBe(true);
      expect(
        battle
          .observe('hill')
          .ownEntities.some(
            ({ ammunition }) => ammunition !== undefined && ammunition.arrowsRemaining < 24,
          ),
      ).toBe(true);
      expect(
        battle.observe('reed').enemyContacts.every((contact) => !('ammunition' in contact)),
      ).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('resolves a mixed battle and freezes remaining arrows and ammunition at its outcome', () => {
    const scenario = createRangedSkirmishScenario();
    const battle = session(scenario);
    try {
      battle.submit('reed', {
        ...shoot,
        commandId: 'wall',
        groupId: 'reed-wall',
        order: { kind: 'engage' },
      });
      battle.submit('reed', { ...shoot, commandId: 'reserve', groupId: 'reed-reserve' });
      battle.advanceTicks(scenario.skirmish!.timeLimitTicks, true);
      expect(battle.battleFinished).toBe(true);
      const ended = battle.observe('reed');
      expect(ended.battleOutcome?.status).toBe('victory');
      expect(
        ended.rangedEvents!.some((event) => event.kind === 'impact' && event.result === 'body-hit'),
      ).toBe(true);
      expect(
        ended.ownEntities.some(({ condition }) =>
          condition!.wounds.some(({ woundId }) => woundId.startsWith('arrow-')),
        ),
      ).toBe(true);
      battle.advanceTicks(50);
      const frozen = battle.observe('reed');
      expect(frozen.battleOutcome).toEqual(ended.battleOutcome);
      expect(frozen.projectiles).toEqual(ended.projectiles);
      expect(frozen.rangedEvents).toEqual(ended.rangedEvents);
      expect(frozen.ownEntities).toEqual(ended.ownEntities);
    } finally {
      battle.dispose();
    }
  }, 30_000);

  it.each([1, 2, 4] as const)(
    'has identical arrow and combat state at equal Worker ticks at %i×',
    (rate) => {
      const scenario = createRangedScenario();
      const battle = session(scenario);
      const { worker, send, responses } = workerHarness();
      try {
        battle.submit('reed', shoot);
        battle.advanceTicks(100);
        send({
          kind: 'initialize',
          battleId,
          scenario,
          playerFactionId: 'reed',
          initialRate: rate,
        });
        send({ kind: 'submit-command', command: shoot });
        let now = 0;
        let tick = 0;
        while (tick < 100 && now < 4_000) {
          now += 5;
          worker.pulse(now);
          const payload = responses.at(-1)?.payload;
          if (payload?.kind === 'frame') tick = payload.observation.tick;
        }
        expect(tick).toBe(100);
        expect(send({ kind: 'observe' }, now)).toMatchObject({
          observation: battle.observe('reed'),
        });
      } finally {
        worker.dispose();
        battle.dispose();
      }
    },
  );
});
