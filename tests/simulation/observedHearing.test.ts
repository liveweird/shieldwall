import { describe, expect, it } from 'vitest';

import type {
  ArenaObstacle,
  FactionObservation,
  LivingEntity,
  ObservedEnvironment,
  Terrain,
} from '../../packages/contracts/src/index.js';
import { canHearReferenceFootstep } from '../../packages/simulation/src/acoustics.js';
import {
  createObservedHearingJob,
  type ObservedHearingEstimate,
  type ReferenceSoundClass,
} from '../../packages/simulation/src/observedHearing.js';
import type { ObservedSightSelection } from '../../packages/simulation/src/observedSight.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import {
  CLASHES_RULESET_ID,
  FOOTSTEPS_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

const BOUNDS = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const QUIET: ObservedEnvironment = {
  forcing: {
    illuminanceLux: 12_000,
    meteorologicalOpticalRangeMeters: 1_000,
    rainMillimetersPerHour: 0,
    relativeHumidityFraction: 0.4,
    windMetersPerSecond: { x: 0, z: 0 },
  },
  groundWetnessFraction: 0,
  ambientSightRangeMeters: 1,
};
const RAIN: ObservedEnvironment = {
  ...QUIET,
  forcing: { ...QUIET.forcing, rainMillimetersPerHour: 32 },
};
const SCOUT = { kind: 'warrior', entityId: 'reed-1' } as const;

function flatTerrain(): Terrain {
  return sampleTerrain(
    BOUNDS,
    20,
    20,
    () => 0,
    () => ({ surface: 'grass' }),
  );
}

function warrior(
  entityId: string,
  x: number,
  z: number,
  facingRadians = 0,
  incapacitated = false,
): LivingEntity {
  return {
    entityId,
    factionId: 'reed',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    ...(incapacitated ? { condition: { stamina: 0, wounds: [], incapacitated: true } } : {}),
  };
}

function observation(
  entities: LivingEntity[] = [warrior('reed-1', 0, 0)],
  values: Partial<FactionObservation> = {},
): FactionObservation {
  return {
    schemaVersion: 1,
    rulesetId: FOOTSTEPS_RULESET_ID,
    scenarioId: 'observed-hearing-test',
    battleId: 'observed-hearing-battle',
    factionId: 'reed',
    tick: 23,
    tickHz: 30,
    ownEntities: entities,
    ownGroups: [
      {
        groupId: 'reed-group',
        revision: 1,
        memberIds: entities.map(({ entityId }) => entityId),
        movementMemberIds: [],
        activeOrder: { kind: 'hold' },
      },
    ],
    enemyContacts: [],
    heardSounds: [],
    arenaBoundsMeters: BOUNDS,
    terrain: flatTerrain(),
    obstacles: [],
    environment: QUIET,
    ...values,
  };
}

function finish(
  source: FactionObservation,
  selection: ObservedSightSelection = SCOUT,
  budget = 32,
  soundClass: ReferenceSoundClass = 'footsteps',
): ObservedHearingEstimate {
  const job = createObservedHearingJob(source, selection, soundClass);
  if (!job) throw new Error('Expected a supported observed-hearing job.');
  for (let step = 0; step < 100_000; step += 1) {
    const result = job.step(budget);
    if (result) return result;
  }
  throw new Error('Observed-hearing job did not finish.');
}

function hasSample(estimate: ObservedHearingEstimate, x: number, z: number): boolean {
  return estimate.audibleSamples.some((sample) => sample.x === x && sample.z === z);
}

describe('L05 observation-derived reference hearing', () => {
  it('exports the exact zero-distance, range-rejection and obstruction predicate', () => {
    let geometryChecks = 0;
    const geometry = {
      blocksVision: () => {
        geometryChecks += 1;
        return false;
      },
    };
    const listener = { positionMeters: { x: 0, y: 0, z: 0 }, facingRadians: 0 };
    expect(canHearReferenceFootstep(listener, listener.positionMeters, QUIET, geometry)).toBe(
      false,
    );
    expect(canHearReferenceFootstep(listener, { x: 0, y: 0, z: 18.01 }, QUIET, geometry)).toBe(
      false,
    );
    expect(geometryChecks).toBe(0);
    expect(canHearReferenceFootstep(listener, { x: 0, y: 0, z: 18 }, QUIET, geometry)).toBe(true);
    expect(geometryChecks).toBe(1);

    const blocked = { blocksVision: () => true };
    expect(canHearReferenceFootstep(listener, { x: 0, y: 0, z: 12 }, QUIET, blocked)).toBe(true);
    expect(canHearReferenceFootstep(listener, { x: 0, y: 0, z: 14 }, QUIET, blocked)).toBe(false);
  });

  it('applies quiet/rain masking and weak side/rear attenuation without ambient sight', () => {
    const quiet = finish(observation());
    const rain = finish(observation(undefined, { environment: RAIN }));
    expect(hasSample(quiet, 0, 16)).toBe(true);
    expect(hasSample(rain, 0, 16)).toBe(false);
    expect(hasSample(quiet, 16, 0)).toBe(true);
    expect(hasSample(quiet, 0, -16)).toBe(false);

    const changedSight = finish(
      observation(undefined, { environment: { ...QUIET, ambientSightRangeMeters: 0 } }),
    );
    expect(changedSight).toEqual(quiet);
  });

  it('uses observed walls and terrain ridges with the authoritative ray endpoints', () => {
    const wall: ArenaObstacle = {
      obstacleId: 'screen',
      boundsMeters: { minX: -2, maxX: 2, minZ: 6, maxZ: 7 },
      heightMeters: 3,
    };
    const wallEstimate = finish(observation(undefined, { obstacles: [wall] }));
    expect(hasSample(wallEstimate, 0, 12)).toBe(true);
    expect(hasSample(wallEstimate, 0, 14)).toBe(false);

    const ridge = sampleTerrain(
      BOUNDS,
      20,
      20,
      (_x, z) => Math.max(0, 5 - Math.abs(z - 8) * 2.5),
      () => ({ surface: 'grass' }),
    );
    const ridgeEstimate = finish(observation(undefined, { terrain: ridge }));
    expect(hasSample(ridgeEstimate, 0, 16)).toBe(false);

    const model = new TerrainModel(BOUNDS, ridge);
    const geometry = createBattleVisibilityGeometry([], model);
    expect(
      canHearReferenceFootstep(
        { positionMeters: { x: 0, y: 0, z: 0 }, facingRadians: 0 },
        { x: 0, y: 0, z: 16 },
        QUIET,
        geometry,
      ),
    ).toBe(false);
  });

  it('distinguishes a chest-height clash from a footstep behind the same cover', () => {
    const cover: ArenaObstacle = {
      obstacleId: 'low-screen',
      boundsMeters: { minX: -2, maxX: 2, minZ: 8, maxZ: 9 },
      heightMeters: 0.9,
    };
    const source = observation(undefined, { rulesetId: CLASHES_RULESET_ID, obstacles: [cover] });
    const footsteps = finish(source);
    const clash = finish(source, SCOUT, 1, 'melee-clash');
    expect(hasSample(footsteps, 0, 14)).toBe(false);
    expect(clash.audibleSamples).toContainEqual({ x: 0, y: 0, z: 14 });

    const rain = finish({ ...source, environment: RAIN }, SCOUT, 32, 'melee-clash');
    expect(hasSample(rain, 0, 14)).toBe(false);
    expect(rain.audibleSamples.length).toBeLessThan(clash.audibleSamples.length);

    const darkness = { ...QUIET, ambientSightRangeMeters: 0 };
    expect(finish({ ...source, environment: darkness }, SCOUT, 32, 'melee-clash')).toEqual(clash);
  });

  it('uses three-dimensional range to the hypothetical contact on elevated ground', () => {
    const highGround = sampleTerrain(
      BOUNDS,
      20,
      20,
      (_x, z) => (z >= 8 ? 20 : 0),
      () => ({ surface: 'grass' }),
    );
    const source = observation(undefined, { rulesetId: CLASHES_RULESET_ID, terrain: highGround });
    expect(finish(source).audibleSamples).toContainEqual({ x: 0, y: 20, z: 8 });
    const clash = finish(source, SCOUT, 32, 'melee-clash');
    expect(hasSample(clash, 0, 8)).toBe(false);
    expect(hasSample(clash, 0, 6)).toBe(true);
  });

  it('unions conscious group members, including routers, and snapshots allowed inputs', () => {
    const entities = [
      warrior('west', -10, 0, -Math.PI / 2),
      warrior('east', 10, 0, Math.PI / 2),
      warrior('incapacitated', 0, 0, 0, true),
    ];
    const source = observation(entities);
    source.ownGroups[0].movementMemberIds = ['west'];
    const job = createObservedHearingJob(source, { kind: 'group', groupId: 'reed-group' })!;
    expect(job.observerCount).toBe(2);
    source.tick = 99;
    source.battleId = 'mutated';
    source.ownEntities[0].facingRadians = Math.PI / 2;
    source.obstacles!.push({
      obstacleId: 'late-wall',
      boundsMeters: { minX: -20, maxX: 20, minZ: -1, maxZ: 1 },
      heightMeters: 4,
    });
    let estimate: ObservedHearingEstimate | undefined;
    while (!estimate) estimate = job.step(1);
    expect(estimate.battleId).toBe('observed-hearing-battle');
    expect(estimate.tick).toBe(23);
    expect(hasSample(estimate, -20, 0)).toBe(true);
    expect(hasSample(estimate, 20, 0)).toBe(true);
    expect(Object.isFrozen(estimate)).toBe(true);
    expect(Object.isFrozen(estimate.audibleSamples)).toBe(true);
    expect(Object.isFrozen(estimate.audibleSamples[0])).toBe(true);
  });

  it.each(['footsteps', 'melee-clash'] as const)(
    'caps %s grid work and ignores unrelated observations',
    (soundClass) => {
      const wide = observation(undefined, {
        rulesetId: CLASHES_RULESET_ID,
        arenaBoundsMeters: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
        terrain: sampleTerrain(
          { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
          20,
          20,
          () => 0,
          () => ({ surface: 'grass' }),
        ),
      });
      const job = createObservedHearingJob(wide, SCOUT, soundClass)!;
      expect(job.step(1)).toBeUndefined();
      expect(() => job.step(0)).toThrow(/positive safe integer/i);
      let estimate: ObservedHearingEstimate | undefined;
      while (!estimate) estimate = job.step(100);
      expect(estimate.spacingMeters).toBe(8);
      expect(estimate.audibleSamples.length).toBeLessThanOrEqual(1_024);
      expect(job.step(1)).toBe(estimate);

      const baseline = observation(undefined, { rulesetId: CLASHES_RULESET_ID });
      const forbiddenVariant = structuredClone(baseline);
      forbiddenVariant.enemyContacts.push({
        entityId: 'visible-enemy',
        observedTick: 23,
        visibility: 'visible',
        positionMeters: { x: 0, y: 0, z: 2 },
      });
      forbiddenVariant.heardSounds!.push({
        heardId: 'unrelated-report',
        soundClass,
        observedTick: 23,
        expiresTick: 100,
        listenerEntityId: 'reed-1',
        listenerPositionMeters: { x: 0, y: 0, z: 0 },
        bearingSector: 0,
      });
      forbiddenVariant.fireEffects = [
        {
          effectId: 'ignored-smoke',
          kind: 'smoke',
          positionMeters: { x: 0, y: 0, z: 4 },
          radiusMeters: 3,
          heightMeters: 4,
          strengthFraction: 1,
          firstObservedTick: 1,
          observedTick: 23,
        },
      ];
      forbiddenVariant.mounts = [
        { riderEntityId: 'reed-1', horseEntityId: 'hidden-horse', phase: 'mounted' },
      ];
      forbiddenVariant.vehicleContacts = [
        {
          vehicleId: 'visible-cart',
          factionId: 'hill',
          profileId: 'cart-v1',
          body: {
            lengthMeters: 3,
            widthMeters: 2,
            heightMeters: 3,
            wheelRadiusMeters: 0.5,
            hitchOffsetMeters: 1,
          },
          positionMeters: { x: 0, y: 0, z: 3 },
          facingRadians: 0,
          speedMetersPerSecond: 0,
          status: 'intact',
          observedTick: 23,
          visibility: 'visible',
        },
      ];
      expect(finish(forbiddenVariant, SCOUT, 32, soundClass)).toEqual(
        finish(baseline, SCOUT, 32, soundClass),
      );
    },
  );

  it('returns undefined outside the exact ruleset or without a supported listener/world', () => {
    const source = observation();
    const clashes = { ...source, rulesetId: CLASHES_RULESET_ID };
    expect(createObservedHearingJob(source, SCOUT, 'melee-clash')).toBeUndefined();
    expect(
      createObservedHearingJob({ ...clashes, terrain: undefined }, SCOUT, 'melee-clash'),
    ).toBeUndefined();
    expect(
      createObservedHearingJob(clashes, { kind: 'warrior', entityId: 'missing' }, 'melee-clash'),
    ).toBeUndefined();
    expect(
      createObservedHearingJob(
        { ...source, rulesetId: 'm3-weather-v2' },
        { kind: 'warrior', entityId: 'reed-1' },
      ),
    ).toBeUndefined();
    expect(
      createObservedHearingJob(
        { ...source, environment: undefined },
        { kind: 'warrior', entityId: 'reed-1' },
      ),
    ).toBeUndefined();
    expect(
      createObservedHearingJob(source, { kind: 'warrior', entityId: 'missing' }),
    ).toBeUndefined();
    expect(createObservedHearingJob(source, { kind: 'group', groupId: 'missing' })).toBeUndefined();
  });
});
