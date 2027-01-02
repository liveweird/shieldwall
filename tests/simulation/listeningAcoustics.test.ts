import { beforeAll, describe, expect, it } from 'vitest';
import type {
  LivingEntity,
  MeleeEvent,
  ObservedEnvironment,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import { AcousticSystem } from '../../packages/simulation/src/acoustics.js';
import {
  createListeningYardScenario,
  LISTENING_CLASH_SPEARMAN_GROUP_ID,
  LISTENING_NEAR_SCREEN,
  LISTENING_SCOUT_GROUP_ID,
  LISTENING_SCOUT_ID,
} from '../../packages/simulation/src/listeningYardScenario.js';
import { listeningClashesRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createWeatherScenario } from '../../packages/simulation/src/weatherScenario.js';

const quiet: ObservedEnvironment = {
  forcing: {
    illuminanceLux: 24_000,
    meteorologicalOpticalRangeMeters: 8_000,
    rainMillimetersPerHour: 0,
    relativeHumidityFraction: 0.55,
    windMetersPerSecond: { x: 0, z: 0 },
  },
  groundWetnessFraction: 0,
  ambientSightRangeMeters: 80,
};

function person(entityId: string, factionId: string, x: number, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: 0,
  };
}

function starts(entities: readonly LivingEntity[]): Map<string, PositionMeters> {
  return new Map(entities.map(({ entityId, positionMeters }) => [entityId, { ...positionMeters }]));
}

beforeAll(async () => initializeRapier());

describe('L05 authoritative footsteps', () => {
  it('emits only after accepted cumulative movement and expires its anonymous frozen report', () => {
    let geometryChecks = 0;
    const system = new AcousticSystem({
      blocksVision: () => {
        geometryChecks += 1;
        return false;
      },
    });
    const listener = person('listener', 'reed', 0, 0);
    const walker = person('walker', 'hill', 0, 6);
    const entities = [listener, walker];

    let previous = starts(entities);
    system.advance(1, entities, previous, quiet);
    walker.positionMeters.z += 0.6;
    system.advance(2, entities, previous, quiet);
    expect(system.soundsForFaction('reed')).toEqual([]);
    previous = starts(entities);
    walker.positionMeters.z += 0.4;
    system.advance(3, entities, previous, quiet);

    const report = system.soundsForFaction('reed')[0];
    expect(report).toMatchObject({
      soundClass: 'footsteps',
      observedTick: 3,
      expiresTick: 153,
      listenerEntityId: 'listener',
      listenerPositionMeters: { x: 0, y: 0, z: 0 },
      bearingSector: 0,
    });
    expect(Object.keys(report).sort()).toEqual([
      'bearingSector',
      'expiresTick',
      'heardId',
      'listenerEntityId',
      'listenerPositionMeters',
      'observedTick',
      'soundClass',
    ]);
    expect(geometryChecks).toBe(1);

    system.advance(152, entities, starts(entities), quiet);
    expect(system.soundsForFaction('reed')).toHaveLength(1);
    system.advance(153, entities, starts(entities), quiet);
    expect(system.soundsForFaction('reed')).toEqual([]);
  });

  it('rejects far candidates before geometry and keeps faction-local IDs invariant', () => {
    let farGeometryChecks = 0;
    const farSystem = new AcousticSystem({
      blocksVision: () => {
        farGeometryChecks += 1;
        return false;
      },
    });
    const farListener = person('far-listener', 'reed', 0, 0);
    const farWalker = person('far-walker', 'hill', 0, 40);
    const farStart = starts([farListener, farWalker]);
    farWalker.positionMeters.z += 1;
    farSystem.advance(1, [farListener, farWalker], farStart, quiet);
    expect(farGeometryChecks).toBe(0);

    const run = (withHillOnlyReport: boolean) => {
      const system = new AcousticSystem({ blocksVision: () => false });
      const reed = person('reed-listener', 'reed', 0, 0);
      const hill = person('hill-listener', 'hill', 100, 0);
      const walker = person('walker', 'third', 101, 0);
      const firstStart = starts([reed, hill, walker]);
      if (withHillOnlyReport) walker.positionMeters.x += 1;
      system.advance(1, [reed, hill, walker], firstStart, quiet);
      walker.positionMeters = { x: 0, y: 0, z: 6 };
      const secondStart = starts([reed, hill, walker]);
      walker.positionMeters.z += 1;
      system.advance(31, [reed, hill, walker], secondStart, quiet);
      return system.soundsForFaction('reed')[0].heardId;
    };
    expect(run(true)).toBe(run(false));
  });

  it('queues the authored patrol, distinguishes quiet from rain, and replays identically', () => {
    const quietSession = new BattleSession(
      'listening-quiet-test',
      createListeningYardScenario('quiet'),
      createRapierSpatialQueries,
    );
    const rainSession = new BattleSession(
      'listening-rain-test',
      createListeningYardScenario('rain'),
      createRapierSpatialQueries,
    );
    try {
      quietSession.advanceTicks(210);
      rainSession.advanceTicks(210);
      expect(quietSession.observe('reed').heardSounds?.length).toBeGreaterThan(0);
      expect(rainSession.observe('reed').heardSounds).toEqual([]);
      expect(quietSession.exportTrace().commands[0]).toMatchObject({
        receivedTick: 0,
        origin: 'ai',
        command: { commandId: 'listening-patrol' },
        outcome: { status: 'executed', executeTick: 1 },
      });
      const replay = replayTrace(quietSession.exportTrace(), createRapierSpatialQueries);
      expect(replay.exportTrace()).toEqual(quietSession.exportTrace());
      replay.dispose();
    } finally {
      quietSession.dispose();
      rainSession.dispose();
    }
  });

  it('hears the rain-masked patrol after approaching and is invariant to tick batching', () => {
    const run = (steps: readonly number[]) => {
      const scenario = createListeningYardScenario('rain');
      const session = new BattleSession(
        'listening-approach-test',
        scenario,
        createRapierSpatialQueries,
      );
      try {
        expect(
          session.submit('reed', {
            schemaVersion: 1,
            battleId: 'listening-approach-test',
            commandId: 'approach-screen',
            issuerFactionId: 'reed',
            groupId: LISTENING_SCOUT_GROUP_ID,
            groupRevision: 1,
            order: { kind: 'move', destinationMeters: LISTENING_NEAR_SCREEN },
          }).status,
        ).toBe('accepted');
        for (const step of steps) session.advanceTicks(step);
        const observation = session.observe('reed');
        expect(
          observation.ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID),
        ).toMatchObject({ positionMeters: { x: 0, z: 2 } });
        expect(observation.heardSounds?.length).toBeGreaterThan(0);
        return observation.heardSounds;
      } finally {
        session.dispose();
      }
    };
    expect(run([210])).toEqual(run(Array(53).fill(4).concat(2)));
  });

  it('does not turn a physically blocked patrol into footstep bursts', () => {
    const scenario = createListeningYardScenario('quiet');
    const patrol = scenario.entities.filter(({ factionId }) => factionId === 'hill');
    scenario.entities.push(
      ...patrol.map((entity, index) => ({
        ...structuredClone(entity),
        entityId: `reed-blocker-${index + 1}`,
        factionId: 'reed',
        positionMeters: { ...entity.positionMeters, x: -3.15 },
        condition: { ...entity.condition!, incapacitated: true },
      })),
    );
    const session = new BattleSession(
      'listening-blocked-test',
      scenario,
      createRapierSpatialQueries,
    );
    try {
      session.advanceTicks(30);
      const blockedPositions = session
        .observe('hill')
        .ownEntities.filter(({ entityId }) => entityId.startsWith('hill-patrol-'))
        .map(({ positionMeters }) => positionMeters);
      session.advanceTicks(30);
      expect(session.observe('reed').heardSounds).toEqual([]);
      expect(
        session
          .observe('hill')
          .ownEntities.filter(({ entityId }) => entityId.startsWith('hill-patrol-'))
          .every(({ positionMeters }) => positionMeters.x < -3.2),
      ).toBe(true);
      expect(
        session
          .observe('hill')
          .ownEntities.filter(({ entityId }) => entityId.startsWith('hill-patrol-'))
          .map(({ positionMeters }) => positionMeters),
      ).toEqual(blockedPositions);
    } finally {
      session.dispose();
    }
  });

  it('rejects invalid patrol references and omits sounds from predecessor observations', () => {
    const invalid = createListeningYardScenario();
    invalid.listeningPatrol!.groupId = 'missing-patrol';
    expect(
      () => new BattleSession('invalid-listening', invalid, createRapierSpatialQueries),
    ).toThrow(/listening patrol must reference a scenario group/i);
    const invalidDestination = createListeningYardScenario();
    invalidDestination.listeningPatrol!.destinationMeters = { x: 100, z: 0 };
    expect(
      () =>
        new BattleSession(
          'invalid-listening-destination',
          invalidDestination,
          createRapierSpatialQueries,
        ),
    ).toThrow(/listening patrol destination must be viable/i);

    const weather = new BattleSession(
      'weather-predecessor',
      createWeatherScenario('daylight'),
      createRapierSpatialQueries,
    );
    try {
      expect(weather.observe('reed')).not.toHaveProperty('heardSounds');
    } finally {
      weather.dispose();
    }
  });
});

describe('L05 authoritative melee clashes', () => {
  it('uses physical distance to the contact when it is high above the listener', () => {
    let geometryChecks = 0;
    const system = new AcousticSystem({
      blocksVision: () => {
        geometryChecks += 1;
        return false;
      },
    });
    const listener = person('listener', 'reed', 0, 0);
    const impact: MeleeEvent = {
      tick: 1,
      attackerId: 'attacker',
      targetId: 'defender',
      result: 'shield-block',
      contactPositionMeters: { x: 0, y: 30, z: 6 },
    };
    system.recordMeleeClashes(1, [listener], [impact], quiet);
    expect(system.soundsForFaction('reed')).toEqual([]);
    expect(geometryChecks).toBe(0);

    system.recordMeleeClashes(
      2,
      [listener],
      [{ ...impact, tick: 2, contactPositionMeters: { x: 0, y: 8, z: 6 } }],
      quiet,
    );
    expect(system.soundsForFaction('reed')).toEqual([
      expect.objectContaining({ soundClass: 'melee-clash', observedTick: 2, bearingSector: 0 }),
    ]);
    expect(geometryChecks).toBe(1);
  });

  it('only emits current defensive contacts, isolates their cooldown from footsteps, and excludes both participants', () => {
    const geometryTargets: PositionMeters[] = [];
    const system = new AcousticSystem({
      blocksVision: (_from, to) => {
        geometryTargets.push(to);
        return false;
      },
    });
    const listener = person('listener', 'reed', 0, 0);
    const attacker = person('attacker', 'hill', 0, 5);
    const defender = person('defender', 'hill', 0, 7);
    const entities = [listener, attacker, defender];
    const firstPositions = starts(entities);
    attacker.positionMeters.z += 1;
    system.advance(1, entities, firstPositions, quiet);
    const footsteps = system.soundsForFaction('reed')[0];
    const contactPositionMeters = { x: 0.1, y: 1.25, z: 6.4 };
    const impact: MeleeEvent = {
      tick: 1,
      attackerId: attacker.entityId,
      targetId: defender.entityId,
      result: 'shield-block',
      contactPositionMeters,
    };
    system.recordMeleeClashes(
      1,
      entities,
      [
        { ...impact, tick: 0 },
        { ...impact, contactPositionMeters: undefined },
        { ...impact, result: 'obstructed' },
        { ...impact, result: 'hit' },
        { ...impact, result: 'miss' },
      ],
      quiet,
    );
    expect(system.soundsForFaction('reed')).toEqual([footsteps]);

    system.recordMeleeClashes(1, entities, [impact], quiet);
    expect(geometryTargets.at(-1)).toEqual(contactPositionMeters);
    const firstClash = system.soundsForFaction('reed')[1];
    expect(firstClash).toMatchObject({ soundClass: 'melee-clash', observedTick: 1 });
    expect(
      system.soundsForFaction('hill').every(({ soundClass }) => soundClass === 'footsteps'),
    ).toBe(true);

    system.recordMeleeClashes(
      30,
      entities,
      [
        {
          ...impact,
          tick: 30,
          result: 'shield-deflect',
          attackerId: defender.entityId,
          targetId: attacker.entityId,
        },
      ],
      quiet,
    );
    expect(system.soundsForFaction('reed')).toEqual([footsteps, firstClash]);
    system.recordMeleeClashes(
      31,
      entities,
      [{ ...impact, tick: 31, result: 'weapon-parry' }],
      quiet,
    );
    expect(system.soundsForFaction('reed')).toEqual([
      footsteps,
      expect.objectContaining({ soundClass: 'melee-clash', observedTick: 31, expiresTick: 181 }),
    ]);
    system.recordMeleeClashes(
      61,
      entities,
      [{ ...impact, tick: 61, result: 'shield-deflect' }],
      quiet,
    );
    expect(system.soundsForFaction('reed')).toEqual([
      footsteps,
      expect.objectContaining({ soundClass: 'melee-clash', observedTick: 61 }),
    ]);
  });

  it('hears a real obscured shield contact in quiet and masks the same contact in rain', () => {
    const quietRun = listeningClashesRun('quiet', 'listen');
    const rainRun = listeningClashesRun('rain', 'listen');
    const quietTrace = runHeadless(quietRun, createRapierSpatialQueries);
    const rainTrace = runHeadless({ ...rainRun, finalTick: 210 }, createRapierSpatialQueries);
    const [quietReed, quietHill] = quietTrace.finalObservations!;
    const [rainReed, rainHill] = rainTrace.finalObservations!;
    const firstBlock = quietHill.meleeEvents?.[0];
    expect(firstBlock).toMatchObject({
      tick: 11,
      attackerId: 'hill-spearman-1',
      targetId: 'reed-archer-1',
      result: 'shield-block',
      contactPositionMeters: { z: -6 },
    });
    expect(rainHill.meleeEvents?.[0]).toEqual(firstBlock);
    expect(quietReed.enemyContacts).toEqual([]);
    expect(quietReed.meleeEvents).toEqual([]);
    expect(quietHill.heardSounds).toEqual([]);
    expect(quietReed.heardSounds).toEqual([
      {
        heardId: 'melee-clash-11-0',
        soundClass: 'melee-clash',
        listenerEntityId: LISTENING_SCOUT_ID,
        listenerPositionMeters: { x: 0, y: 0, z: 5 },
        bearingSector: 4,
        observedTick: 11,
        expiresTick: 161,
      },
    ]);
    expect(rainReed.enemyContacts).toEqual([]);
    expect(rainReed.meleeEvents).toEqual([]);
    expect(rainReed.heardSounds).toEqual([]);
  });

  it('recovers the clash after a legal move in rain and replays its exact observations', () => {
    const trace = runHeadless(listeningClashesRun('rain', 'approach'), createRapierSpatialQueries);
    const [reed, hill] = trace.finalObservations!;
    expect(trace.commands[0].outcome).toMatchObject({ status: 'executed', executeTick: 12 });
    expect(reed.ownEntities.find(({ entityId }) => entityId === LISTENING_SCOUT_ID)).toMatchObject({
      positionMeters: { x: 0, y: 0, z: 2 },
    });
    const reports = reed.heardSounds!.filter(({ soundClass }) => soundClass === 'melee-clash');
    expect(reports).toEqual([
      {
        heardId: 'melee-clash-63-0',
        soundClass: 'melee-clash',
        listenerEntityId: LISTENING_SCOUT_ID,
        listenerPositionMeters: { x: 0, y: 0, z: expect.closeTo(2.1944241436, 8) },
        bearingSector: 4,
        observedTick: 63,
        expiresTick: 213,
      },
    ]);
    expect(hill.meleeEvents!.find(({ tick }) => tick === 63)).toMatchObject({
      result: 'shield-block',
    });
    expect(reed.enemyContacts).toEqual([]);
    expect(reed.meleeEvents).toEqual([]);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  });

  it('does not refresh old impacts and expires the report after an ordinary hold stops the attacks', () => {
    const run = listeningClashesRun('quiet', 'expire');
    const beforeExpiry = runHeadless({ ...run, finalTick: 160 }, createRapierSpatialQueries);
    const afterExpiry = runHeadless(run, createRapierSpatialQueries);
    expect(beforeExpiry.finalObservations![0].heardSounds).toEqual([
      expect.objectContaining({ soundClass: 'melee-clash', observedTick: 11, expiresTick: 161 }),
    ]);
    expect(afterExpiry.commands[0]).toMatchObject({
      command: { groupId: LISTENING_CLASH_SPEARMAN_GROUP_ID, order: { kind: 'hold' } },
      outcome: { status: 'executed', executeTick: 12 },
    });
    expect(afterExpiry.finalObservations![1].meleeEvents).toEqual([
      expect.objectContaining({ tick: 11, result: 'shield-block' }),
    ]);
    expect(afterExpiry.finalObservations![0].heardSounds).toEqual([]);
  });
});
