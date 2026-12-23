import { beforeAll, describe, expect, it } from 'vitest';
import type {
  CommandOrder,
  FactionObservation,
  LivingEntity,
  Scenario,
  WorkerResponse,
  Wound,
} from '../../packages/contracts/src/index.js';
import {
  advanceCharacterCondition,
  characterReadiness,
} from '../../packages/simulation/src/characterCondition.js';
import {
  createChokepointScenario,
  createTrafficScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  acceptFormationStep,
  formationTempo,
  nextFormationStep,
  type FormationPlan,
} from '../../packages/simulation/src/formation.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  BattleSession,
  CHARACTER_CONDITION_RULESET_ID,
  CROWD_MOVEMENT_RULESET_ID,
} from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'condition-test';
const legWound: Wound = {
  woundId: 'old-leg-wound',
  region: 'left-leg',
  kind: 'cut',
  severity: 0.6,
};
const armWound: Wound = {
  woundId: 'old-arm-wound',
  region: 'right-arm',
  kind: 'blunt',
  severity: 0.4,
};

function equip(entity: LivingEntity, index: number, wounded = false): LivingEntity {
  return {
    ...entity,
    equipment: {
      weaponProfileId: ['norse-spear', 'norse-sword', 'norse-axe'][index % 3],
      shieldProfileId: 'norse-round-shield',
    },
    condition: { stamina: wounded ? 0.5 : 1, wounds: wounded ? [legWound, armWound] : [] },
  };
}

function fixture(count = 4): Scenario {
  const entities: LivingEntity[] = Array.from({ length: count }, (_, index) => ({
    entityId: `blue-${index}`,
    factionId: 'blue',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: index - (count - 1) / 2, y: 0, z: 6 },
    facingRadians: 0,
  }));
  entities.push({
    entityId: 'red-0',
    factionId: 'red',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 10, y: 0, z: -10 },
    facingRadians: 0,
  });
  return {
    schemaVersion: 1,
    scenarioId: 'condition-fixture',
    rulesetId: CHARACTER_CONDITION_RULESET_ID,
    seed: 11,
    tickHz: 30,
    arenaBoundsMeters: { minX: -16, maxX: 16, minZ: -16, maxZ: 16 },
    factionIds: ['blue', 'red'],
    contactPolicy: 'all-visible-sandbox',
    entities: entities.map((entity, index) => equip(entity, index, index === 0)),
    groups: [
      {
        groupId: 'line',
        factionId: 'blue',
        memberIds: entities.slice(0, count).map((entity) => entity.entityId),
      },
      { groupId: 'sentry', factionId: 'red', memberIds: ['red-0'] },
    ],
  };
}

function submit(
  session: BattleSession,
  groupId: string,
  commandId: string,
  order: CommandOrder,
  factionId = 'blue',
  groupRevision = 1,
) {
  return session.submit(factionId, {
    schemaVersion: 1,
    battleId,
    commandId,
    groupId,
    groupRevision,
    issuerFactionId: factionId,
    order,
  });
}

function allOwn(session: BattleSession, scenario: Scenario): LivingEntity[] {
  return scenario.factionIds.flatMap((faction) => session.observe(faction).ownEntities);
}

function verifyTick(
  session: BattleSession,
  scenario: Scenario,
  before: readonly LivingEntity[],
): LivingEntity[] {
  session.advanceTicks(1);
  const after = allOwn(session, scenario);
  const sweeps = after.map((entity, index) => ({
    from: before[index].positionMeters,
    to: entity.positionMeters,
  }));
  for (const [index, entity] of after.entries()) {
    const previous = before[index];
    const sweep = sweeps[index];
    const travel = Math.hypot(sweep.to.x - sweep.from.x, sweep.to.z - sweep.from.z);
    expect(travel).toBeLessThanOrEqual(
      characterReadiness(previous.equipment!, previous.condition!).movementSpeedMetersPerSecond /
        30 +
        1e-8,
    );
    expect(entity.condition).toEqual(
      advanceCharacterCondition(previous.condition!, previous.equipment!, travel),
    );
    expect(entity.equipment).toEqual(previous.equipment);
    expect(staticSweepIsClear(sweep, scenario.arenaBoundsMeters, scenario.obstacles ?? [])).toBe(
      true,
    );
    for (let other = index + 1; other < sweeps.length; other++)
      expect(segmentsWithinDistance(sweep, sweeps[other], CHARACTER_RADIUS_METERS * 2)).toBe(false);
  }
  return after;
}

beforeAll(async () => {
  await initializeRapier();
});

describe('authoritative equipment and condition', () => {
  it('requires known loadouts and valid unique wounds in the new ruleset only', () => {
    const missing = fixture();
    delete missing.entities[0].equipment;
    expect(() => new BattleSession(battleId, missing, createRapierSpatialQueries)).toThrow(
      /known equipment/,
    );
    const unknown = fixture();
    unknown.entities[0].equipment!.weaponProfileId = 'absent-weapon';
    expect(() => new BattleSession(battleId, unknown, createRapierSpatialQueries)).toThrow(
      /known equipment/,
    );
    const duplicate = fixture();
    duplicate.entities[0].condition!.wounds.push({ ...legWound, severity: 0.8 });
    expect(() => new BattleSession(battleId, duplicate, createRapierSpatialQueries)).toThrow(
      /duplicate wound IDs/,
    );
    const incompatible = fixture();
    incompatible.rulesetId = CROWD_MOVEMENT_RULESET_ID;
    expect(() => new BattleSession(battleId, incompatible, createRapierSpatialQueries)).toThrow(
      /require the character condition ruleset/,
    );
    const invalid = fixture();
    invalid.entities[0].condition!.stamina = 1.01;
    expect(() => new BattleSession(battleId, invalid, createRapierSpatialQueries)).toThrow();
  });

  it('uses the slowest warrior for rigid travel and restores stamina during hold without healing wounds', () => {
    const scenario = fixture(2);
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const initial = session.observe('blue').ownEntities;
      expect(session.tick).toBe(0);
      submit(session, 'line', 'move-1', { kind: 'move', destinationMeters: { x: 0, z: 10 } });
      expect(session.observe('blue').ownEntities).toEqual(initial);
      let before = allOwn(session, scenario);
      const firstStep = Math.min(
        ...initial.map(
          (entity) =>
            characterReadiness(entity.equipment!, entity.condition!).movementSpeedMetersPerSecond /
            30,
        ),
      );
      let after = verifyTick(session, scenario, before);
      expect(after[0].positionMeters.z - before[0].positionMeters.z).toBeCloseTo(firstStep, 12);
      expect(after[1].positionMeters.z - before[1].positionMeters.z).toBeCloseTo(firstStep, 12);
      for (let tick = 0; tick < 89; tick++) {
        before = after;
        after = verifyTick(session, scenario, before);
      }
      const tired = session.observe('blue').ownEntities;
      expect(tired[0].condition!.stamina).toBeLessThan(initial[0].condition!.stamina);
      expect(tired[1].condition!.stamina).toBeLessThan(initial[1].condition!.stamina);
      submit(session, 'line', 'hold-1', { kind: 'hold' });
      session.advanceTicks(300);
      const rested = session.observe('blue').ownEntities;
      expect(rested.map(({ positionMeters }) => positionMeters)).toEqual(
        tired.map(({ positionMeters }) => positionMeters),
      );
      expect(rested[0].condition!.stamina).toBeGreaterThan(tired[0].condition!.stamina);
      expect(rested[0].condition!.wounds).toEqual(initial[0].condition!.wounds);
      expect(rested[1].condition!.stamina).toBe(1);
    } finally {
      session.dispose();
    }
  });

  it('progresses synchronized formations using individual path budgets and keeps exact slots', () => {
    const scenario = fixture();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      submit(session, 'line', 'form-column', {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: 0 },
      });
      let before = allOwn(session, scenario);
      for (let tick = 0; tick < 500; tick++) {
        before = verifyTick(session, scenario, before);
        if (session.observe('blue').ownGroups[0].movement?.status === 'arrived') break;
      }
      const observed = session.observe('blue');
      expect(observed.ownGroups[0].movement?.status).toBe('arrived');
      expect(observed.ownEntities.map(({ positionMeters }) => positionMeters.x)).toEqual([
        0, 0, 0, 0,
      ]);
      expect(
        observed.ownEntities.map(({ positionMeters }) => positionMeters.z).sort((a, b) => a - b),
      ).toEqual([4.5, 5.5, 6.5, 7.5]);
      expect(observed.ownEntities.every((entity) => entity.facingRadians === 0)).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('recovers stamina while an occupied reformation waits and resumes without partial progress', () => {
    const scenario = fixture(2);
    scenario.entities[0].positionMeters.x = -1;
    scenario.entities[1].positionMeters.x = 1;
    scenario.entities[2].positionMeters = { x: 0, y: 0, z: 6.5 };
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      submit(session, 'line', 'occupied-form', {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: 0 },
      });
      let before = allOwn(session, scenario);
      for (let tick = 0; tick < 300; tick++) {
        before = verifyTick(session, scenario, before);
        if (session.observe('blue').ownGroups[0].movement?.reason === 'occupied') break;
      }
      const blocked = session.observe('blue');
      expect(blocked.ownGroups[0].movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
        phase: 'reforming',
      });
      session.advanceTicks(60);
      const resting = session.observe('blue');
      expect(resting.ownEntities.map((entity) => entity.positionMeters)).toEqual(
        blocked.ownEntities.map((entity) => entity.positionMeters),
      );
      expect(resting.ownEntities[0].condition!.stamina).toBeGreaterThan(
        blocked.ownEntities[0].condition!.stamina,
      );
      expect(resting.ownEntities[0].condition!.wounds).toEqual(
        blocked.ownEntities[0].condition!.wounds,
      );
      submit(
        session,
        'sentry',
        'clear-form',
        { kind: 'move', destinationMeters: { x: 0, z: 10 } },
        'red',
      );
      before = allOwn(session, scenario);
      for (let tick = 0; tick < 1000; tick++) {
        before = verifyTick(session, scenario, before);
        if (session.observe('blue').ownGroups[0].movement?.status === 'arrived') break;
      }
      expect(session.observe('blue').ownGroups[0].movement?.status).toBe('arrived');
    } finally {
      session.dispose();
    }
  });

  it('does not constrain synchronized tempo by a short path that fits the individual budget', () => {
    const plan: FormationPlan = {
      offsets: [],
      stages: [
        {
          from: [
            { x: 0, z: 0 },
            { x: 0, z: 2 },
          ],
          to: [
            { x: 0.6, z: 0 },
            { x: 1.2, z: 2 },
          ],
          ticks: 20,
        },
      ],
      acceptedTicks: 0,
      stageIndex: 0,
    };
    expect(formationTempo(plan, [0.03, 0.06])).toBeCloseTo(1);
    const tempo = formationTempo(plan, [0.015, 0.06]);
    expect(tempo).toBeCloseTo(0.5);
    expect(nextFormationStep(plan, tempo)).toEqual([
      { x: 0.015, z: 0 },
      { x: 0.03, z: 2 },
    ]);
    expect(plan.acceptedTicks).toBe(0);
    expect(acceptFormationStep(plan, tempo)).toBe(false);
    expect(plan.acceptedTicks).toBeCloseTo(0.5);
  });

  it.each(['chokepoint', 'traffic'] as const)(
    'uses individual budgets and retains arrival during %s travel',
    (arena) => {
      const scenario =
        arena === 'chokepoint' ? createChokepointScenario() : createTrafficScenario();
      scenario.rulesetId = CHARACTER_CONDITION_RULESET_ID;
      scenario.entities = scenario.entities.map((entity, index) =>
        equip(entity, index, index === 0 || index === 8),
      );
      const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        submit(
          session,
          'reed-line',
          'gate-line',
          { kind: 'move', destinationMeters: { x: -7, z: arena === 'chokepoint' ? -6 : -9 } },
          'reed',
        );
        if (arena === 'traffic')
          submit(
            session,
            'reed-reserve',
            'gate-reserve',
            { kind: 'move', destinationMeters: { x: -7, z: 8 } },
            'reed',
          );
        let before = allOwn(session, scenario);
        for (let tick = 0; tick < 4200; tick++) {
          before = verifyTick(session, scenario, before);
          const groups = session.observe('reed').ownGroups;
          if (
            groups[0].movement?.status === 'arrived' &&
            (arena === 'chokepoint' || groups[1].movement?.status === 'arrived')
          )
            break;
        }
        const result = session.observe('reed');
        expect(result.ownGroups[0].movement?.status, JSON.stringify(result.ownGroups)).toBe(
          'arrived',
        );
        if (arena === 'traffic') expect(result.ownGroups[1].movement?.status).toBe('arrived');
        expect(result.ownEntities[0].condition!.wounds).toEqual([legWound, armWound]);
      } finally {
        session.dispose();
      }
    },
    20_000,
  );

  it('regrouping conserves equipment and wounds and only applies ordinary stationary recovery', () => {
    const scenario = fixture();
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const before = allOwn(session, scenario);
      submit(session, 'line', 'split', {
        kind: 'split',
        memberIds: ['blue-0'],
        newGroupId: 'detachment-0-injured',
      });
      const split = verifyTick(session, scenario, before);
      expect(
        session.observe('blue').ownGroups.find((group) => group.groupId === 'detachment-0-injured')
          ?.memberIds,
      ).toEqual(['blue-0']);
      submit(
        session,
        'line',
        'merge',
        { kind: 'merge', sourceGroupId: 'detachment-0-injured', sourceGroupRevision: 1 },
        'blue',
        2,
      );
      verifyTick(session, scenario, split);
      expect(session.observe('blue').ownGroups).toHaveLength(1);
      expect(session.observe('blue').ownEntities[0].condition!.wounds).toEqual([
        legWound,
        armWound,
      ]);
    } finally {
      session.dispose();
    }
  });

  it.each([1, 2, 4] as const)('replays identical condition at equal worker ticks (%sx)', (rate) => {
    const scenario = fixture(2);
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
    const command = {
      schemaVersion: 1,
      battleId,
      commandId: 'worker-move',
      groupId: 'line',
      groupRevision: 1,
      issuerFactionId: 'blue',
      order: { kind: 'move', destinationMeters: { x: 0, z: 10 } },
    };
    try {
      worker.receive(
        request('ready', {
          kind: 'initialize',
          battleId,
          scenario,
          playerFactionId: 'blue',
          initialRate: rate,
        }),
        0,
      );
      worker.receive(request('move', { kind: 'submit-command', command }), 0);
      direct.submit('blue', command);
      direct.advanceTicks(120);
      for (let ms = 5; ms <= 4000 / rate; ms += 5) worker.pulse(ms);
      worker.receive(request('observe', { kind: 'observe' }), 4000 / rate);
      const response = responses.at(-1)?.payload;
      expect(response?.kind).toBe('frame');
      if (response?.kind !== 'frame') throw new Error('Expected worker frame.');
      expect(response.observation).toEqual(direct.observe('blue'));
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

  it('exposes visible equipment but never opposing condition and keeps hidden contacts absent', () => {
    for (const contactPolicy of ['hidden', 'all-visible-sandbox'] as const) {
      const scenario = fixture();
      scenario.contactPolicy = contactPolicy;
      const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      try {
        const observation: FactionObservation = session.observe('blue');
        if (contactPolicy === 'hidden') expect(observation.enemyContacts).toEqual([]);
        else {
          expect(observation.enemyContacts[0].equipment).toEqual(
            scenario.entities.at(-1)?.equipment,
          );
          expect(observation.enemyContacts[0]).not.toHaveProperty('condition');
        }
        expect(observation.ownEntities[0].condition).toEqual(scenario.entities[0].condition);
      } finally {
        session.dispose();
      }
    }
  });
});
