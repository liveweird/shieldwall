import { beforeAll, describe, expect, it } from 'vitest';
import type {
  LivingEntity,
  ObservedEnvironment,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import { AcousticSystem } from '../../packages/simulation/src/acoustics.js';
import {
  createListeningYardScenario,
  LISTENING_NEAR_SCREEN,
  LISTENING_SCOUT_GROUP_ID,
  LISTENING_SCOUT_ID,
} from '../../packages/simulation/src/listeningYardScenario.js';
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
