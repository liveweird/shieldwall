import { describe, expect, it } from 'vitest';
import type {
  ArenaObstacle,
  FireDefinition,
  LivingEntity,
  ObservedEnvironment,
  StructureDefinition,
} from '../../packages/contracts/src/index.js';
import { FireSystem, type FireFrame } from '../../packages/simulation/src/fire.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
  type DynamicSightConditions,
  type VisibilityGeometry,
} from '../../packages/simulation/src/perception.js';
import {
  StructureObservationProjection,
  StructureSystem,
  type StructureState,
} from '../../packages/simulation/src/structures.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

const terrain = new TerrainModel(
  { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
  { cellsX: 1, cellsZ: 1, heightsMeters: [0, 0, 0, 0], cells: [{ surface: 'grass' }] },
);
const obstacle: ArenaObstacle = {
  obstacleId: 'storehouse',
  boundsMeters: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
  heightMeters: 3,
};
const fireDefinition: FireDefinition = {
  patches: [
    {
      patchId: 'storehouse-timber',
      positionMeters: { x: -2, z: 0 },
      radiusMeters: 0.75,
      materialId: 'timber',
      initialFuelFraction: 1,
      initialMoistureFraction: 0,
      ignitionTick: 0,
    },
  ],
};
const structureDefinition: StructureDefinition = {
  obstacleId: obstacle.obstacleId,
  fuelPatchId: fireDefinition.patches[0].patchId,
  integritySecondsAtFullFlame: 1,
};

function fireFrame(tick: number, flameStrengthFraction: number): FireFrame {
  return Object.freeze({
    tick,
    patches: Object.freeze([
      Object.freeze({
        patchId: fireDefinition.patches[0].patchId,
        positionMeters: Object.freeze({ x: -2, y: 0, z: 0 }),
        radiusMeters: 0.75,
        fuelFraction: 1,
        moistureFraction: flameStrengthFraction > 0 ? 0 : 1,
        flameStrengthFraction,
        heatFraction: flameStrengthFraction,
        flameHeightMeters: flameStrengthFraction,
        smokeStrengthFraction: flameStrengthFraction,
        smokeCenterMeters: Object.freeze({ x: -2, y: 0, z: 0 }),
        smokeRadiusMeters: flameStrengthFraction,
        smokeHeightMeters: flameStrengthFraction,
      }),
    ]),
  });
}

function system(
  definitions: readonly StructureDefinition[] = [structureDefinition],
  obstacles: readonly ArenaObstacle[] = [obstacle],
  fire: FireDefinition = fireDefinition,
  initial = fireFrame(0, 1),
): StructureSystem {
  return new StructureSystem(definitions, obstacles, fire, terrain, initial);
}

function warrior(entityId: string, factionId: string, x: number, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: z >= 0 ? Math.PI : 0,
  };
}

function destroyed(state: StructureState): StructureState {
  return Object.freeze({ ...state, status: 'destroyed', integrityFraction: 0 });
}

function weather(): ObservedEnvironment {
  return {
    forcing: {
      illuminanceLux: 12_000,
      meteorologicalOpticalRangeMeters: 6_000,
      rainMillimetersPerHour: 0,
      relativeHumidityFraction: 0.2,
      windMetersPerSecond: { x: 0, z: 0 },
    },
    groundWetnessFraction: 0,
    ambientSightRangeMeters: 80,
  };
}

describe('S19b fictional structure domain', () => {
  it('starts burning without tick-zero damage, cools to permanent damage, and destroys once', () => {
    const structures = system();
    const initial = structures.current;
    expect(initial[0]).toMatchObject({ status: 'burning', integrityFraction: 1 });
    expect(Object.isFrozen(initial)).toBe(true);
    expect(Object.isFrozen(initial[0].obstacle.boundsMeters)).toBe(true);

    expect(structures.advance(fireFrame(1, 0.5))).toEqual([]);
    expect(structures.current[0].integrityFraction).toBeCloseTo(1 - 0.5 / 30);
    const beforeRejectedFrame = structures.current;
    expect(() => structures.advance({ tick: 2, patches: [] })).toThrow(/retain/);
    expect(structures.current).toBe(beforeRejectedFrame);
    expect(structures.advance(fireFrame(2, 0))).toEqual([]);
    expect(structures.current[0]).toMatchObject({ status: 'damaged' });
    const cooledIntegrity = structures.current[0].integrityFraction;
    expect(structures.advance(fireFrame(3, 0))).toEqual([]);
    expect(structures.current[0].integrityFraction).toBe(cooledIntegrity);

    for (let tick = 4; tick <= 33; tick += 1) {
      const newlyDestroyed = structures.advance(fireFrame(tick, 1));
      if (tick < 33) expect(newlyDestroyed).toEqual([]);
      else expect(newlyDestroyed).toEqual(['storehouse']);
    }
    expect(structures.current[0]).toMatchObject({ status: 'destroyed', integrityFraction: 0 });
    expect(structures.advance(fireFrame(34, 0))).toEqual([]);
    expect(structures.current[0].status).toBe('destroyed');
    expect(() => structures.advance(fireFrame(36, 1))).toThrow(/consecutive/);
  });

  it('rejects duplicate or invalid references, non-timber and unreachable or obstructed fuel', () => {
    expect(() => system([structureDefinition, structureDefinition])).toThrow(/unique/);
    expect(() => system([{ ...structureDefinition, obstacleId: 'missing' }])).toThrow(/reference/);
    expect(() =>
      system(undefined, undefined, {
        patches: [{ ...fireDefinition.patches[0], materialId: 'brush' }],
      }),
    ).toThrow(/timber/);
    expect(() =>
      system(undefined, undefined, {
        patches: [{ ...fireDefinition.patches[0], positionMeters: { x: 0, z: 0 } }],
      }),
    ).toThrow(/outside/);
    expect(() =>
      system(undefined, undefined, {
        patches: [{ ...fireDefinition.patches[0], positionMeters: { x: -5, z: 0 } }],
      }),
    ).toThrow(/one metre/);

    const screen: ArenaObstacle = {
      obstacleId: 'screen',
      boundsMeters: { minX: -1.7, maxX: -1.3, minZ: -0.5, maxZ: 0.5 },
      heightMeters: 2,
    };
    expect(() => system(undefined, [obstacle, screen])).toThrow(/unobstructed/);
  });

  it('requires one ordinary smoke-respecting observer to inspect a destroyed footprint', () => {
    const original = system().current;
    const projection = new StructureObservationProjection(
      original,
      new Set(['reed', 'hill']),
      terrain,
    );
    expect(projection.observe('reed')[0]).toMatchObject({
      status: 'intact',
      visibility: 'last-seen',
      observedTick: 0,
    });

    const separateObservers = [warrior('left', 'reed', -2, 4), warrior('right', 'reed', 2, 4)];
    const splitGeometry: VisibilityGeometry = {
      blocksVision(from, to) {
        return (from.x < 0 && to.x > 0) || (from.x > 0 && to.x < 0);
      },
    };
    const collapsed = [destroyed(original[0])];
    expect(
      projection.capture(createVisualFrame(1, separateObservers, splitGeometry), collapsed),
    ).toEqual([]);
    expect(projection.observe('reed')[0]).toMatchObject({
      status: 'intact',
      visibility: 'last-seen',
    });

    const smoke: DynamicSightConditions = {
      sightRangeAt: (_point, ambient) => ambient,
      blocksVision: () => true,
    };
    expect(
      projection.capture(
        createVisualFrame(2, [warrior('reed', 'reed', 0, 4)], splitGeometry, undefined, 80, smoke),
        collapsed,
      ),
    ).toEqual([]);

    const factionWall: VisibilityGeometry = {
      blocksVision(from) {
        return from.z < 0;
      },
    };
    const clearReedHiddenHill = createVisualFrame(
      3,
      [warrior('reed', 'reed', 0, 4), warrior('hill', 'hill', 0, -4)],
      factionWall,
    );
    expect(projection.capture(clearReedHiddenHill, collapsed)).toEqual(['reed']);
    expect(projection.observe('reed')[0]).toMatchObject({
      status: 'destroyed',
      visibility: 'visible',
      observedTick: 3,
    });
    expect(projection.observe('hill')[0]).toMatchObject({
      status: 'intact',
      visibility: 'last-seen',
      observedTick: 0,
    });
    expect(projection.capture(clearReedHiddenHill, collapsed)).toEqual([]);
  });

  it('observes standing geometry only through ordinary terrain, obstacle and smoke sight', () => {
    const original = system().current;
    const projection = new StructureObservationProjection(original, new Set(['reed']), terrain);
    const observer = warrior('reed', 'reed', 0, 4);
    const solids = createObstacleVisibilityGeometry([obstacle]);
    projection.capture(createVisualFrame(1, [observer], solids), original);
    expect(projection.observe('reed')[0]).toMatchObject({
      status: 'burning',
      visibility: 'visible',
      observedTick: 1,
    });

    projection.capture(
      createVisualFrame(2, [observer], solids, undefined, 80, {
        sightRangeAt: (_point, ambient) => ambient,
        blocksVision: () => true,
      }),
      original,
    );
    expect(projection.observe('reed')[0]).toMatchObject({
      status: 'burning',
      visibility: 'last-seen',
      observedTick: 1,
    });
  });

  it('refreshes only fire spread neighbors when obstacle layout changes', () => {
    const patches: FireDefinition['patches'] = [
      {
        ...fireDefinition.patches[0],
        patchId: 'source',
        positionMeters: { x: -2, z: 0 },
        radiusMeters: 0.75,
      },
      {
        ...fireDefinition.patches[0],
        patchId: 'target',
        positionMeters: { x: 2, z: 0 },
        radiusMeters: 0.75,
        ignitionTick: undefined,
      },
    ];
    const screen: ArenaObstacle = {
      obstacleId: 'screen',
      boundsMeters: { minX: -0.2, maxX: 0.2, minZ: -1, maxZ: 1 },
      heightMeters: 2,
    };
    const refreshed = new FireSystem({ patches }, terrain, [screen], 17, 1_000, weather());
    const blocked = new FireSystem({ patches }, terrain, [screen], 17, 1_000, weather());
    const initial = refreshed.current;
    refreshed.updateObstacles([screen]);
    expect(refreshed.current).toBe(initial);
    refreshed.updateObstacles([]);
    expect(refreshed.current).toBe(initial);

    for (let tick = 1; tick <= 300; tick += 1) {
      refreshed.advance(tick, weather());
      blocked.advance(tick, weather());
    }
    expect(
      refreshed.current.patches.find(({ patchId }) => patchId === 'target')!.flameStrengthFraction,
    ).toBeGreaterThan(0);
    expect(
      blocked.current.patches.find(({ patchId }) => patchId === 'target')!.flameStrengthFraction,
    ).toBe(0);
  });
});
