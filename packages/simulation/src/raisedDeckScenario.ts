import type { Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { OVERLAP_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const RAISED_DECK_GROUND_ID = 'ground';
export const RAISED_DECK_PLATFORM_ID = 'raised-platform';
export const RAISED_DECK_STAIRS_ID = 'raised-stairs';
export const RAISED_DECK_GROUND_WALKER_ID = 'reed-ground-walker';
export const RAISED_DECK_STAIR_WALKER_ID = 'reed-stair-walker';
export const RAISED_DECK_HILL_OBSERVER_ID = 'hill-deck-watch';
export const RAISED_DECK_DESTINATION = { x: 0, z: 0 } as const;
const BOUNDS = { minX: -12, maxX: 12, minZ: -14, maxZ: 14 };

/** Two independently ordered soldiers approach the same horizontal point on separate levels. */
export function createRaisedDeckScenario(): Scenario {
  const { entities: source, factionIds, tickHz } = createPerceptionScenario();
  const template = source.find(({ factionId }) => factionId === 'hill')!;
  const entities: Scenario['entities'] = [
    {
      ...structuredClone(template),
      entityId: RAISED_DECK_GROUND_WALKER_ID,
      factionId: 'reed',
      positionMeters: { x: 0, y: 0, z: 9 },
      facingRadians: Math.PI,
    },
    {
      ...structuredClone(template),
      entityId: RAISED_DECK_STAIR_WALKER_ID,
      factionId: 'reed',
      positionMeters: { x: 0, y: 0, z: -11.5 },
      facingRadians: 0,
    },
    {
      ...structuredClone(template),
      entityId: RAISED_DECK_HILL_OBSERVER_ID,
      factionId: 'hill',
      positionMeters: { x: 2, y: 0, z: 1.5 },
      facingRadians: Math.atan2(-2, -1.5) + 2 * Math.PI,
    },
  ];
  return {
    schemaVersion: 1,
    scenarioId: 'raised-deck',
    rulesetId: OVERLAP_RULESET_ID,
    seed: 131_001,
    tickHz,
    arenaBoundsMeters: BOUNDS,
    factionIds,
    entities,
    groups: entities.map(({ entityId, factionId, facingRadians }) => ({
      groupId: entityId,
      factionId,
      memberIds: [entityId],
      initialFormation: { filesPerRank: 1, facingRadians },
    })),
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      BOUNDS,
      24,
      28,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    walkableStructure: {
      platforms: [
        {
          surfaceId: RAISED_DECK_PLATFORM_ID,
          boundsMeters: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 },
          elevationMeters: 3,
          thicknessMeters: 0.25,
        },
      ],
      stairs: [
        {
          connectionId: RAISED_DECK_STAIRS_ID,
          fromSurfaceId: RAISED_DECK_GROUND_ID,
          toSurfaceId: RAISED_DECK_PLATFORM_ID,
          lowerLandingMeters: { x: 0, z: -9 },
          upperLandingMeters: { x: 0, z: -3 },
          widthMeters: 1.4,
          stepCount: 12,
        },
      ],
    },
    surfaceAssignments: entities.map(({ entityId }) => ({
      entityId,
      supportId: RAISED_DECK_GROUND_ID,
    })),
  };
}
