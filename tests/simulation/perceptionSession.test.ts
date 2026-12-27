import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseWorkerResponse,
  type Command,
  type CommandOrder,
  type Scenario,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import {
  createPerceptionScenario,
  createPerceptionSkirmishScenario,
  createRangedScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'perception-test';

beforeAll(async () => {
  await initializeRapier();
});

function session(scenario = createPerceptionScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function order(
  commandId: string,
  groupId: string,
  intent: CommandOrder,
  factionId = 'reed',
): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    order: intent,
  };
}

function archer(battle: BattleSession) {
  return battle.observe('reed').ownEntities.find(({ entityId }) => entityId === 'reed-archer-1')!;
}

function smallFixture(): Scenario {
  const scenario = createPerceptionScenario();
  const bowman = scenario.entities.find(({ entityId }) => entityId === 'reed-archer-1')!;
  const opponent = scenario.entities.find(({ entityId }) => entityId === 'hill-target-1')!;
  bowman.positionMeters = { x: 0, y: 0, z: 12 };
  opponent.positionMeters = { x: 0, y: 0, z: -12 };
  scenario.entities = [bowman, opponent];
  scenario.groups = [
    { groupId: 'reed-archers', factionId: 'reed', memberIds: [bowman.entityId] },
    { groupId: 'hill-targets', factionId: 'hill', memberIds: [opponent.entityId] },
  ];
  return scenario;
}

describe('S17 authoritative perception and combat boundaries', () => {
  it('requires the versioned contact policy and initializes both factions behind opaque cover', () => {
    expect(() => session({ ...createRangedScenario(), contactPolicy: 'line-of-sight' })).toThrow();
    expect(() => session({ ...createPerceptionScenario(), contactPolicy: 'hidden' })).toThrow();
    const battle = session();
    try {
      const initial = battle.observe('reed');
      expect(parseFactionObservation(initial)).toEqual(initial);
      expect(initial).toMatchObject({
        rulesetId: 'm3-perception-v1',
        tick: 0,
        enemyContacts: [],
        projectiles: [],
        rangedEvents: [],
      });
      expect(battle.observe('hill').enemyContacts).toEqual([]);
      expect(
        battle.submit('reed', order('shoot-blind', 'reed-archers', { kind: 'shoot' })).status,
      ).toBe('accepted');
      battle.advanceTicks(150);
      expect(archer(battle).ammunition?.arrowsRemaining).toBe(3);
      expect(archer(battle).rangedState?.phase).toBe('ready');
      expect(battle.observe('reed').enemyContacts).toEqual([]);
    } finally {
      battle.dispose();
    }
  });

  it('keeps a scout sighting available to command while the personally occluded archer cannot shoot', () => {
    const scenario = smallFixture();
    const scout = structuredClone(scenario.entities[1]);
    scout.entityId = 'reed-scout-1';
    scout.factionId = 'reed';
    scout.positionMeters = { x: 14, y: 0, z: 6 };
    scout.facingRadians = Math.PI;
    scenario.entities.push(scout);
    scenario.groups.push({
      groupId: 'reed-scouts',
      factionId: 'reed',
      memberIds: [scout.entityId],
    });
    const battle = session(scenario);
    try {
      expect(battle.observe('reed').enemyContacts).toMatchObject([
        { entityId: 'hill-target-1', observedTick: 0, visibility: 'visible' },
      ]);
      battle.submit('reed', order('shoot-with-scout', 'reed-archers', { kind: 'shoot' }));
      battle.advanceTicks(140);
      expect(archer(battle).ammunition?.arrowsRemaining).toBe(3);
      expect(archer(battle).rangedState?.phase).toBe('ready');
      battle.submit(
        'reed',
        order('flank-with-bow', 'reed-archers', {
          kind: 'move',
          destinationMeters: { x: 12, z: 5 },
        }),
      );
      battle.advanceTicks(350);
      expect(
        battle.observe('reed').ownGroups.find(({ groupId }) => groupId === 'reed-archers')?.movement
          ?.status,
      ).toBe('arrived');
      battle.submit(
        'reed',
        order('face-target', 'reed-archers', {
          kind: 'form',
          formation: { filesPerRank: 1, facingRadians: Math.PI },
        }),
      );
      battle.advanceTicks(100);
      battle.submit('reed', order('shoot-with-sight', 'reed-archers', { kind: 'shoot' }));
      battle.advanceTicks(140);
      expect(archer(battle).ammunition!.arrowsRemaining).toBeLessThan(3);
      expect(battle.observe('reed').rangedEvents).toContainEqual(
        expect.objectContaining({ kind: 'release' }),
      );
    } finally {
      battle.dispose();
    }
  });

  it('returns mutable, detached position and ranged equipment for a visible enemy', () => {
    const scenario = smallFixture();
    scenario.obstacles = [];
    const bowman = scenario.entities[0];
    const battle = session(scenario);
    try {
      const first = battle.observe('hill').enemyContacts[0];
      expect(first).toMatchObject({ entityId: bowman.entityId, visibility: 'visible' });
      const ranged = first.equipment!.ranged!;
      first.positionMeters.x += 1;
      ranged.bowProfileId = 'caller-mutation';

      const second = battle.observe('hill').enemyContacts[0];
      expect(second.positionMeters).toEqual(bowman.positionMeters);
      expect(second.equipment).toEqual(bowman.equipment);
      expect(second.positionMeters).not.toBe(first.positionMeters);
      expect(second.equipment).not.toBe(first.equipment);
      expect(second.equipment!.ranged).not.toBe(ranged);
    } finally {
      battle.dispose();
    }
  });

  it('freezes last-seen position, orientation and timestamp while hidden opponents move', () => {
    const scenario = smallFixture();
    scenario.obstacles = [];
    const battle = session(scenario);
    try {
      const observed = battle.observe('reed').enemyContacts[0];
      expect(observed).toMatchObject({ visibility: 'visible', observedTick: 0 });
      battle.submit(
        'reed',
        order('look-away', 'reed-archers', {
          kind: 'form',
          formation: { filesPerRank: 1, facingRadians: 0 },
        }),
      );
      battle.advanceTicks(100);
      const remembered = battle.observe('reed').enemyContacts[0];
      expect(remembered.visibility).toBe('last-seen');
      expect(remembered.observedTick).toBeLessThan(battle.tick);
      expect(remembered.positionMeters).toEqual(observed.positionMeters);
      battle.submit(
        'hill',
        order(
          'hidden-travel',
          'hill-targets',
          {
            kind: 'move',
            destinationMeters: { x: 7, z: -20 },
          },
          'hill',
        ),
      );
      for (let step = 0; step < 3; step += 1) {
        battle.advanceTicks(100);
        expect(battle.observe('reed').enemyContacts[0]).toEqual(remembered);
        expect(battle.exportTrace().finalObservations?.[0].enemyContacts[0]).toEqual(remembered);
      }
      const changed = battle.observe('hill').ownEntities[0].positionMeters;
      expect(changed).not.toEqual(remembered.positionMeters);
      battle.submit(
        'reed',
        order('look-back', 'reed-archers', {
          kind: 'form',
          formation: { filesPerRank: 1, facingRadians: Math.PI },
        }),
      );
      battle.advanceTicks(100);
      expect(battle.observe('reed').enemyContacts[0]).toMatchObject({
        visibility: 'visible',
        observedTick: battle.tick,
        positionMeters: changed,
      });
      const trace = parseReplayTrace(battle.exportTrace());
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('loses an aim behind cover and preserves the arrow until sight returns', () => {
    const scenario = smallFixture();
    scenario.entities[0].positionMeters = { x: 0, y: 0, z: 0 };
    scenario.entities[0].facingRadians = 0;
    scenario.entities[1].positionMeters = { x: 2, y: 0, z: 8 };
    scenario.obstacles = [
      {
        obstacleId: 'corner',
        heightMeters: 3,
        boundsMeters: { minX: -2, maxX: 0.5, minZ: 3, maxZ: 4 },
      },
    ];
    const battle = session(scenario);
    try {
      battle.submit('reed', order('first-draw', 'reed-archers', { kind: 'shoot' }));
      battle.advanceTicks(31);
      expect(archer(battle).rangedState?.phase).toBe('drawing');
      battle.submit(
        'hill',
        order(
          'duck-behind-wall',
          'hill-targets',
          {
            kind: 'move',
            destinationMeters: { x: -1, z: 8 },
          },
          'hill',
        ),
      );
      battle.advanceTicks(100);
      expect(archer(battle).ammunition?.arrowsRemaining).toBe(3);
      expect(battle.observe('reed').rangedEvents).toEqual([]);
      expect(battle.observe('reed').enemyContacts[0].visibility).toBe('last-seen');
      battle.submit(
        'hill',
        order(
          'step-out',
          'hill-targets',
          {
            kind: 'move',
            destinationMeters: { x: 3, z: 8 },
          },
          'hill',
        ),
      );
      battle.advanceTicks(180);
      expect(archer(battle).ammunition!.arrowsRemaining).toBeLessThan(3);
      expect(battle.observe('reed').enemyContacts[0].visibility).toBe('visible');
    } finally {
      battle.dispose();
    }
  });

  it('uses individual facing for local attack acquisition and enemy morale pressure', () => {
    const front = smallFixture();
    front.obstacles = [];
    front.entities[0].positionMeters = { x: 0, y: 0, z: 0 };
    front.entities[0].facingRadians = 0;
    front.entities[1].positionMeters = { x: 0, y: 0, z: 1.1 };
    const behind = structuredClone(front);
    behind.entities[1].positionMeters.z = -1.1;
    const visible = session(front);
    const concealed = session(behind);
    try {
      visible.advanceTicks(30);
      concealed.advanceTicks(30);
      expect(archer(visible).condition!.morale).toBeLessThan(archer(concealed).condition!.morale!);
      visible.submit('reed', order('engage', 'reed-archers', { kind: 'engage' }));
      concealed.submit('reed', order('engage', 'reed-archers', { kind: 'engage' }));
      visible.advanceTicks(1);
      concealed.advanceTicks(1);
      expect(archer(visible).meleeState?.phase).toBe('wind-up');
      expect(archer(concealed).meleeState?.phase).toBe('ready');
      expect(concealed.observe('reed').enemyContacts).toEqual([]);
    } finally {
      visible.dispose();
      concealed.dispose();
    }
  });

  it('keeps hidden-state variations equivalent to the CPU and uses ordinary reconnaissance orders', () => {
    const scenario = createPerceptionSkirmishScenario();
    const altered = structuredClone(scenario);
    for (const entity of altered.entities.filter(({ factionId }) => factionId === 'reed')) {
      entity.positionMeters.z += 2;
      entity.condition!.stamina = 0.85;
    }
    const first = session(scenario);
    const second = session(altered);
    try {
      expect(first.observe('hill').enemyContacts).toEqual([]);
      expect(first.observe('hill')).toEqual(second.observe('hill'));
      first.advanceTicks(25);
      second.advanceTicks(25);
      expect(first.observe('hill')).toEqual(second.observe('hill'));
      expect(first.exportTrace().commands).toEqual(second.exportTrace().commands);
      expect(first.exportTrace().aiDecisions).toEqual(second.exportTrace().aiDecisions);
      expect(first.exportTrace().commands).toContainEqual(
        expect.objectContaining({
          origin: 'ai',
          command: expect.objectContaining({ order: expect.objectContaining({ kind: 'move' }) }),
        }),
      );
    } finally {
      first.dispose();
      second.dispose();
    }
  });

  it('lets the CPU use an ordinary Shoot order when its archers have a personal sightline', () => {
    const scenario = createPerceptionSkirmishScenario();
    scenario.obstacles = [];
    const battle = session(scenario);
    try {
      battle.advanceTicks(450);
      expect(battle.exportTrace().commands).toContainEqual(
        expect.objectContaining({
          origin: 'ai',
          command: expect.objectContaining({ order: { kind: 'shoot' } }),
          outcome: expect.objectContaining({ status: 'executed' }),
        }),
      );
      expect(
        battle
          .observe('hill')
          .ownEntities.some(
            ({ ammunition }) => ammunition !== undefined && ammunition.arrowsRemaining < 24,
          ),
      ).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('publishes a newly incapacitated visible target on the resolution tick and freezes that sighting', () => {
    const scenario = smallFixture();
    scenario.seed = 13_016;
    scenario.obstacles = [];
    scenario.entities[0].positionMeters = { x: 0, y: 0, z: 8 };
    const victim = scenario.entities[1];
    victim.positionMeters = { x: 0, y: 0, z: 0 };
    victim.facingRadians = Math.PI;
    victim.condition!.wounds = [
      { woundId: 'old-arm-left', region: 'left-arm', kind: 'cut', severity: 0.42 },
      { woundId: 'old-arm-right', region: 'right-arm', kind: 'cut', severity: 0.41 },
      { woundId: 'old-leg-left', region: 'left-leg', kind: 'cut', severity: 0.41 },
      { woundId: 'old-leg-right', region: 'right-leg', kind: 'cut', severity: 0.41 },
    ];
    const battle = session(scenario);
    try {
      battle.submit('reed', order('terminal-shot', 'reed-archers', { kind: 'shoot' }));
      battle.advanceTicks(180, true);
      expect(battle.battleFinished).toBe(true);
      const ending = battle.observe('reed');
      expect(ending.battleOutcome).toMatchObject({
        status: 'victory',
        winnerFactionId: 'reed',
        resolvedTick: battle.tick,
      });
      expect(ending.enemyContacts[0]).toMatchObject({
        visibility: 'visible',
        observedTick: battle.tick,
        meleeState: { phase: 'incapacitated', phaseStartedTick: battle.tick },
      });
      expect(battle.observe('hill').ownEntities[0].condition?.incapacitated).toBe(true);
      battle.advanceTicks(50);
      expect(battle.observe('reed').enemyContacts).toEqual(ending.enemyContacts);
    } finally {
      battle.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'is observation-invariant on the Worker at %i× and active pause',
    (rate) => {
      const scenario = smallFixture();
      scenario.obstacles = [];
      const battle = session(scenario);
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
      try {
        const shoot = order('shoot', 'reed-archers', { kind: 'shoot' });
        battle.submit('reed', shoot);
        battle.advanceTicks(100);
        send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
        send({ kind: 'submit-command', command: shoot });
        const paused = send({ kind: 'observe' }, 0);
        worker.pulse(500);
        if (paused?.kind !== 'frame') throw new Error('Missing paused observation');
        expect(send({ kind: 'observe' }, 500)).toMatchObject({
          observation: paused.observation,
        });
        send({ kind: 'set-rate', rate }, 500);
        let now = 500;
        let tick = 0;
        while (tick < 100 && now < 4_500) {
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
