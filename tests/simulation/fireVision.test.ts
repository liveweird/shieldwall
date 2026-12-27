import { describe, expect, it } from 'vitest';
import type {
  LivingEntity,
  ObservedEnvironment,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import {
  FireObservationProjection,
  fireSightConditions,
  type FireSightSource,
} from '../../packages/simulation/src/fireVision.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
  TerrainSightCache,
} from '../../packages/simulation/src/perception.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

const open = createObstacleVisibilityGeometry([]);
const daylight: ObservedEnvironment = {
  forcing: createWeatherDefinition('daylight').keyframes[0].forcing,
  groundWetnessFraction: 0,
  ambientSightRangeMeters: 80,
};
const night: ObservedEnvironment = {
  forcing: createWeatherDefinition('night').keyframes[0].forcing,
  groundWetnessFraction: 0,
  ambientSightRangeMeters: 13.5,
};

function warrior(entityId: string, factionId: string, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z },
    facingRadians: factionId === 'reed' ? Math.PI : 0,
  };
}

function source(
  kind: FireSightSource['kind'],
  positionMeters: PositionMeters,
  values: Partial<FireSightSource> = {},
): FireSightSource {
  return {
    sourceId: `private-fuel:${kind}`,
    kind,
    positionMeters,
    radiusMeters: 1.6,
    heightMeters: 3,
    strengthFraction: 1,
    ...values,
  };
}

describe('S19a smoke and firelight observation boundaries', () => {
  it('uses the same body ray for terrain and smoke instead of fusing two different clear samples', () => {
    const entities = [warrior('reed', 'reed', 4), warrior('hill', 'hill', -4)];
    const cache = new TerrainSightCache();
    let staticRays = 0;
    const geometry = {
      blocksVision: (_from: PositionMeters, to: PositionMeters) => {
        staticRays += 1;
        return to.y < 1.4;
      },
    };
    const dynamic = {
      sightRangeAt: (_point: PositionMeters, ambient: number) => ambient,
      blocksVision: (_from: PositionMeters, to: PositionMeters) => to.y > 1.4,
    };
    const hidden = createVisualFrame(1, entities, geometry, cache, 80, dynamic);
    expect(hidden.canSeeEntity('reed', 'hill')).toBe(false);
    expect(staticRays).toBe(2);
    const cleared = createVisualFrame(2, entities, geometry, cache, 80, {
      ...dynamic,
      blocksVision: () => false,
    });
    expect(cleared.canSeeEntity('reed', 'hill')).toBe(true);
    expect(staticRays).toBe(2);
    expect(hidden.canSeeEntity('reed', 'hill')).toBe(false);
  });

  it('obscures a stationary target and an event behind a smoke cylinder, then clears both', () => {
    const reed = warrior('reed', 'reed', 4);
    const hill = warrior('hill', 'hill', -4);
    const entities = [reed, hill];
    const smoke = source('smoke', { x: 0, y: 0, z: 0 });
    const cache = new TerrainSightCache();
    const obscured = createVisualFrame(
      1,
      entities,
      open,
      cache,
      80,
      fireSightConditions([smoke], daylight, open),
    );
    expect(obscured.contactsForFaction('reed')).toEqual([]);
    expect(obscured.factionSeesPoint('reed', { x: 0, y: 1.5, z: -4 })).toBe(false);
    expect(obscured.factionSeesPoint('reed', { x: 0, y: 13, z: -4 })).toBe(true);
    const later = createVisualFrame(2, entities, open, cache, 80);
    expect(later.canSeeEntity(reed.entityId, hill.entityId)).toBe(true);
    expect(later.factionSeesPoint('reed', { x: 0, y: 1.5, z: -4 })).toBe(true);
  });

  it('lights a dark target while respecting a barrier between the fire and the target', () => {
    const entities = [warrior('reed', 'reed', 10), warrior('hill', 'hill', -9)];
    const flame = source('flame', { x: -4, y: 0, z: -9 }, { radiusMeters: 2 });
    expect(
      createVisualFrame(
        1,
        entities,
        open,
        undefined,
        night.ambientSightRangeMeters,
      ).factionSeesEntity('reed', 'hill'),
    ).toBe(false);
    const localLight = fireSightConditions([flame], night, open);
    expect(
      createVisualFrame(
        1,
        entities,
        open,
        undefined,
        night.ambientSightRangeMeters,
        localLight,
      ).factionSeesEntity('reed', 'hill'),
    ).toBe(true);
    const wall = createObstacleVisibilityGeometry([
      {
        obstacleId: 'light-screen',
        boundsMeters: { minX: -2.6, maxX: -1.6, minZ: -10, maxZ: -8 },
        heightMeters: 3,
      },
    ]);
    expect(
      createVisualFrame(
        1,
        entities,
        wall,
        undefined,
        night.ambientSightRangeMeters,
        fireSightConditions([flame], night, wall),
      ).factionSeesEntity('reed', 'hill'),
    ).toBe(false);
    const foggyNight = {
      ...night,
      forcing: { ...night.forcing, meteorologicalOpticalRangeMeters: 22 },
    };
    expect(
      createVisualFrame(
        1,
        entities,
        open,
        undefined,
        night.ambientSightRangeMeters,
        fireSightConditions([flame], foggyNight, open),
      ).factionSeesEntity('reed', 'hill'),
    ).toBe(false);
  });

  it('leaves a hidden flame private when a separate plume is visible, and keeps its alias on reacquisition', () => {
    const entities = [warrior('reed', 'reed', 8)];
    const fire = source('flame', { x: 0, y: 0, z: -8 });
    const smoke = source('smoke', { x: 4, y: 0, z: -4 });
    const covered = createObstacleVisibilityGeometry([
      {
        obstacleId: 'fire-screen',
        boundsMeters: { minX: -1, maxX: 1, minZ: -0.5, maxZ: 0.5 },
        heightMeters: 4,
      },
    ]);
    const projection = new FireObservationProjection();
    const factions = new Set(['reed']);
    const sources = [fire, smoke];
    projection.capture(
      createVisualFrame(
        5,
        entities,
        covered,
        undefined,
        80,
        fireSightConditions(sources, daylight, covered),
      ),
      sources,
      factions,
    );
    const first = projection.observe('reed');
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      kind: 'smoke',
      positionMeters: smoke.positionMeters,
      firstObservedTick: 5,
      observedTick: 5,
    });
    expect(JSON.stringify(first)).not.toContain('private-fuel');
    projection.capture(createVisualFrame(6, entities, covered), [], factions);
    expect(projection.observe('reed')).toEqual([]);
    projection.capture(
      createVisualFrame(
        7,
        entities,
        covered,
        undefined,
        80,
        fireSightConditions(sources, daylight, covered),
      ),
      sources,
      factions,
    );
    expect(projection.observe('reed')[0]).toMatchObject({
      effectId: first[0].effectId,
      firstObservedTick: 5,
      observedTick: 7,
    });
  });
});
