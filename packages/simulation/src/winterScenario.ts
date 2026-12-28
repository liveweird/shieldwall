import type { Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { WINTER_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

export const WINTER_LAYOUTS = ['dry', 'snow', 'falling'] as const;
export type WinterLayout = (typeof WINTER_LAYOUTS)[number];
export const WINTER_MARCH_GROUP_ID = 'reed-winter-line';
export const WINTER_ARCHER_GROUP_ID = 'reed-winter-archer';
export const WINTER_MARCH_DESTINATION = { x: -4, z: -7 } as const;
export const WINTER_NEAR_TARGET_ID = 'hill-winter-near';
export const WINTER_FAR_TARGET_ID = 'hill-winter-far';
export const WINTER_SNOWFALL_TICK = 120;
const BOUNDS = { minX: -20, maxX: 20, minZ: -20, maxZ: 40 };

/** Matched marching and bow stations on the same meadow in three snow conditions. */
export function createWinterScenario(layout: WinterLayout = 'falling'): Scenario {
  const base = createPerceptionScenario();
  const footman = base.entities.find(({ factionId }) => factionId === 'hill')!;
  const archer = base.entities.find(({ factionId }) => factionId === 'reed')!;
  const marchIds = Array.from({ length: 4 }, (_, index) => `reed-winter-line-${index + 1}`);
  const places = [
    { entityId: WINTER_NEAR_TARGET_ID, z: 12 },
    { entityId: WINTER_FAR_TARGET_ID, z: 33 },
  ];
  const forcing = {
    ...createWeatherDefinition('daylight').keyframes[0].forcing,
    snowfallMillimetersPerHour: 0,
  };
  const terrain = sampleTerrain(
    BOUNDS,
    40,
    60,
    () => 0,
    (x, z) => ({ surface: z > -2 && z < 2 && x < 3 ? 'earth' : 'grass' }),
  );
  return applyTerrain(
    {
      ...base,
      scenarioId: `winter-meadow-${layout}`,
      rulesetId: WINTER_RULESET_ID,
      seed: 130_901,
      arenaBoundsMeters: BOUNDS,
      contactPolicy: 'line-of-sight',
      entities: [
        ...marchIds.map((entityId, index) => ({
          ...footman,
          entityId,
          factionId: 'reed',
          positionMeters: { x: -4 + (index - 1.5) * 0.85, y: 0, z: 10 },
          facingRadians: Math.PI,
        })),
        {
          ...archer,
          entityId: WINTER_ARCHER_GROUP_ID,
          positionMeters: { x: 7, y: 0, z: 0 },
          facingRadians: 0,
          ammunition: { arrowsRemaining: 6 },
        },
        ...places.map(({ entityId, z }) => ({
          ...footman,
          entityId,
          positionMeters: { x: 7, y: 0, z },
          facingRadians: Math.PI,
        })),
      ],
      groups: [
        {
          groupId: WINTER_MARCH_GROUP_ID,
          factionId: 'reed',
          memberIds: marchIds,
          initialFormation: { filesPerRank: 4, facingRadians: Math.PI },
          initialFormationSpacing: 'authored',
        },
        {
          groupId: WINTER_ARCHER_GROUP_ID,
          factionId: 'reed',
          memberIds: [WINTER_ARCHER_GROUP_ID],
          initialFormation: { filesPerRank: 1, facingRadians: 0 },
        },
        ...places.map(({ entityId }) => ({
          groupId: entityId,
          factionId: 'hill',
          memberIds: [entityId],
          initialFormation: { filesPerRank: 1, facingRadians: Math.PI },
        })),
      ],
      obstacles: [],
      environment: {
        initialWetnessFraction: 0,
        initialSnowDepthMillimeters: layout === 'dry' ? 0 : 20,
        keyframes: [
          { tick: 0, forcing },
          ...(layout === 'falling'
            ? [
                {
                  tick: WINTER_SNOWFALL_TICK,
                  forcing: { ...forcing, snowfallMillimetersPerHour: 60 },
                },
              ]
            : []),
        ],
      },
      skirmish: { ...base.skirmish!, aiFactionIds: [], timeLimitTicks: 2_400 },
    },
    terrain,
  );
}
