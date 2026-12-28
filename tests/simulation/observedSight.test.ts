import { describe, expect, it } from 'vitest';

import type {
  ArenaObstacle,
  FactionObservation,
  LivingEntity,
  ObservedEnvironment,
  Terrain,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import {
  createObservedSightJob,
  type ObservedSightEstimate,
  type ObservedSightSelection,
} from '../../packages/simulation/src/observedSight.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';

const DAYLIGHT: ObservedEnvironment = {
  forcing: {
    illuminanceLux: 12_000,
    meteorologicalOpticalRangeMeters: 1_000,
    rainMillimetersPerHour: 0,
    relativeHumidityFraction: 0.4,
    windMetersPerSecond: { x: 0, z: 0 },
  },
  groundWetnessFraction: 0,
  ambientSightRangeMeters: 80,
};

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
  entities: LivingEntity[] | undefined = undefined,
  values: Partial<FactionObservation> = {},
): FactionObservation {
  const roster = entities ?? [warrior('reed-1', 0, 0)];
  return {
    schemaVersion: 1,
    scenarioId: 'observed-sight-test',
    battleId: 'observed-sight-battle',
    factionId: 'reed',
    tick: 17,
    tickHz: 30,
    ownEntities: roster,
    ownGroups: [
      {
        groupId: 'reed-group',
        revision: 1,
        memberIds: roster.map(({ entityId }) => entityId),
        movementMemberIds: [],
        activeOrder: { kind: 'hold' },
      },
    ],
    enemyContacts: [],
    arenaBoundsMeters: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 },
    obstacles: [],
    environment: DAYLIGHT,
    ...values,
  };
}

function finish(
  source: FactionObservation,
  selection: ObservedSightSelection = { kind: 'warrior', entityId: 'reed-1' },
  budget = 32,
): ObservedSightEstimate {
  const job = createObservedSightJob(source, selection);
  if (!job) throw new Error('Expected a supported observed-sight job.');
  for (let step = 0; step < 100_000; step += 1) {
    const result = job.step(budget);
    if (result) return result;
  }
  throw new Error('Observed-sight job did not finish.');
}

function hasSample(estimate: ObservedSightEstimate, x: number, z: number): boolean {
  return estimate.visibleSamples.some((sample) => sample.x === x && sample.z === z);
}

describe('L05 observation-derived sight estimate', () => {
  it('uses the shared 180-degree standing sight rays, ambient range and visible wall geometry', () => {
    const wall: ArenaObstacle = {
      obstacleId: 'screen',
      boundsMeters: { minX: -1, maxX: 1, minZ: 3, maxZ: 3.5 },
      heightMeters: 2.2,
    };
    const estimate = finish(
      observation(undefined, {
        obstacles: [wall],
        environment: { ...DAYLIGHT, ambientSightRangeMeters: 6 },
      }),
    );

    expect(hasSample(estimate, 0, 2)).toBe(true);
    expect(hasSample(estimate, 0, -2)).toBe(false);
    expect(hasSample(estimate, 0, 4)).toBe(false);
    expect(hasSample(estimate, 2, 6)).toBe(false);
    expect(hasSample(estimate, 0, 8)).toBe(false);
  });

  it('unions every conscious group roster member, including routers with mixed facings', () => {
    const entities = [
      warrior('west-facing-east', -4, 0, Math.PI / 2),
      warrior('east-facing-west', 4, 0, -Math.PI / 2),
      warrior('incapacitated', 0, 0, 0, true),
    ];
    const source = observation(entities);
    source.ownGroups[0].movementMemberIds = ['west-facing-east'];
    const estimate = finish(source, { kind: 'group', groupId: 'reed-group' }, 1);

    expect(estimate.observerCount).toBe(2);
    expect(hasSample(estimate, 0, 0)).toBe(true);
    expect(hasSample(estimate, 8, 0)).toBe(true);
    expect(hasSample(estimate, -8, 0)).toBe(true);
    expect(createObservedSightJob(source, { kind: 'warrior', entityId: 'incapacitated' })).toBe(
      undefined,
    );
  });

  it('uses public terrain heights, observed flame/smoke and visible vehicle bodies only', () => {
    const terrain: Terrain = {
      cellsX: 1,
      cellsZ: 1,
      heightsMeters: [1, 1, 1, 1],
      cells: [{ surface: 'grass' }],
    };
    const observer = warrior('reed-1', 0, 0);
    observer.positionMeters.y = 1;
    const dark = { ...DAYLIGHT, ambientSightRangeMeters: 2 };
    const flame = {
      effectId: 'observed-flame',
      kind: 'flame' as const,
      positionMeters: { x: 0, y: 1, z: 6 },
      radiusMeters: 2,
      heightMeters: 2,
      strengthFraction: 1,
      firstObservedTick: 1,
      observedTick: 17,
    };
    const lit = finish(
      observation([observer], { terrain, environment: dark, fireEffects: [flame] }),
    );
    expect(lit.visibleSamples.find(({ x, z }) => x === 0 && z === 6)?.y).toBe(1);

    const smoke = {
      ...flame,
      effectId: 'observed-smoke',
      kind: 'smoke' as const,
      positionMeters: { x: 0, y: 1, z: 3 },
      radiusMeters: 1.2,
      heightMeters: 3,
    };
    expect(
      hasSample(
        finish(
          observation([observer], {
            terrain,
            environment: dark,
            fireEffects: [flame, smoke],
          }),
        ),
        0,
        6,
      ),
    ).toBe(false);

    const vehicle: VehicleContact = {
      vehicleId: 'cart',
      factionId: 'hill',
      profileId: 'cart-v1',
      body: { ...vehicleProfile('cart-v1').body, heightMeters: 3 },
      positionMeters: { x: 0, y: 1, z: 3 },
      facingRadians: 0,
      speedMetersPerSecond: 0,
      status: 'intact',
      observedTick: 17,
      visibility: 'visible',
    };
    const clear = observation([observer], {
      terrain,
      vehicleContacts: [{ ...vehicle, visibility: 'last-seen' }],
    });
    const blocked = observation([observer], { terrain, vehicleContacts: [vehicle] });
    expect(hasSample(finish(clear), 0, 6)).toBe(true);
    expect(hasSample(finish(blocked), 0, 6)).toBe(false);
  });

  it('is invariant to hidden contacts and unrelated owned state and snapshots allowed inputs', () => {
    const baseline = observation();
    const variant = structuredClone(baseline);
    variant.enemyContacts.push({
      entityId: 'hidden-enemy',
      observedTick: 17,
      visibility: 'visible',
      positionMeters: { x: 0, y: 0, z: 2 },
    });
    variant.ownEntities.push(warrior('unrelated', 6, 6, Math.PI));
    variant.ownGroups.push({
      groupId: 'unrelated-group',
      revision: 1,
      memberIds: ['unrelated'],
      activeOrder: { kind: 'hold' },
    });
    expect(finish(variant)).toEqual(finish(baseline));

    const mutable = observation();
    const job = createObservedSightJob(mutable, { kind: 'warrior', entityId: 'reed-1' })!;
    mutable.tick = 99;
    mutable.battleId = 'mutated-battle';
    mutable.ownEntities[0].facingRadians = Math.PI;
    mutable.obstacles!.push({
      obstacleId: 'late-wall',
      boundsMeters: { minX: -8, maxX: 8, minZ: 1, maxZ: 1.5 },
      heightMeters: 4,
    });
    let result: ObservedSightEstimate | undefined;
    while (!result) result = job.step(7);
    expect(result.battleId).toBe('observed-sight-battle');
    expect(result.tick).toBe(17);
    expect(hasSample(result, 0, 4)).toBe(true);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.visibleSamples)).toBe(true);
    expect(Object.isFrozen(result.visibleSamples[0])).toBe(true);
  });

  it('coarsens a world-fixed grid below the sample cap and obeys incremental effort budgets', () => {
    const source = observation(undefined, {
      arenaBoundsMeters: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    });
    const job = createObservedSightJob(source, { kind: 'warrior', entityId: 'reed-1' })!;
    expect(job.observerCount).toBe(1);
    expect(job.step(1)).toBeUndefined();
    expect(() => job.step(0)).toThrow(/positive safe integer/i);

    let estimate: ObservedSightEstimate | undefined;
    while (!estimate) estimate = job.step(100);
    expect(estimate.spacingMeters).toBe(8);
    expect(estimate.visibleSamples.length).toBeLessThanOrEqual(1_024);
    expect(job.step(1)).toBe(estimate);
  });

  it('returns undefined for unsupported observation shapes and unknown selections', () => {
    const source = observation();
    expect(
      createObservedSightJob(
        { ...source, arenaBoundsMeters: undefined },
        { kind: 'warrior', entityId: 'reed-1' },
      ),
    ).toBeUndefined();
    expect(
      createObservedSightJob(source, { kind: 'warrior', entityId: 'unknown' }),
    ).toBeUndefined();
    expect(createObservedSightJob(source, { kind: 'group', groupId: 'unknown' })).toBeUndefined();
  });
});
