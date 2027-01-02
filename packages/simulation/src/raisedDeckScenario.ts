import type { Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import {
  OVERLAP_RULESET_ID,
  OVERLAP_V2_RULESET_ID,
  RAISED_DECK_WAYPOINTS_RULESET_ID,
} from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const RAISED_DECK_GROUND_ID = 'ground';
export const RAISED_DECK_PLATFORM_ID = 'raised-platform';
export const RAISED_DECK_STAIRS_ID = 'raised-stairs';
export const RAISED_DECK_GROUND_WALKER_ID = 'reed-ground-walker';
export const RAISED_DECK_STAIR_WALKER_ID = 'reed-stair-walker';
export const RAISED_DECK_HILL_OBSERVER_ID = 'hill-deck-watch';
export const RAISED_DECK_GROUND_GROUP_ID = 'reed-ground-group';
export const RAISED_DECK_PLATFORM_GROUP_ID = 'reed-platform-group';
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

/** The playable singleton deck drill with support-aware waypoints. */
export function createRaisedDeckWaypointsScenario(): Scenario {
  return { ...createRaisedDeckScenario(), rulesetId: RAISED_DECK_WAYPOINTS_RULESET_ID };
}

/** Matched four-person formations can occupy equal horizontal coordinates above and below the deck. */
export function createRaisedDeckGroupsScenario(): Scenario {
  const scenario = createRaisedDeckScenario();
  const template = scenario.entities.find(
    ({ entityId }) => entityId === RAISED_DECK_GROUND_WALKER_ID,
  )!;
  const observer = scenario.entities.find(
    ({ entityId }) => entityId === RAISED_DECK_HILL_OBSERVER_ID,
  )!;
  const matchedGroups = [
    { groupId: RAISED_DECK_GROUND_GROUP_ID, supportId: RAISED_DECK_GROUND_ID, y: 0 },
    { groupId: RAISED_DECK_PLATFORM_GROUP_ID, supportId: RAISED_DECK_PLATFORM_ID, y: 3 },
  ].map(({ groupId, supportId, y }) => {
    const entities = [
      { x: -0.5, y, z: 1.25 },
      { x: 0.5, y, z: 1.25 },
      { x: -0.5, y, z: 2.25 },
      { x: 0.5, y, z: 2.25 },
    ].map((positionMeters, index) => ({
      ...structuredClone(template),
      entityId: `${groupId}-${index + 1}`,
      positionMeters,
    }));
    return {
      entities,
      group: {
        groupId,
        factionId: template.factionId,
        memberIds: entities.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: 2, facingRadians: Math.PI },
      },
      assignments: entities.map(({ entityId }) => ({ entityId, supportId })),
    };
  });
  return {
    ...scenario,
    scenarioId: 'raised-deck-groups',
    rulesetId: OVERLAP_V2_RULESET_ID,
    entities: [...matchedGroups.flatMap(({ entities }) => entities), observer],
    groups: [
      ...matchedGroups.map(({ group }) => group),
      scenario.groups.find(({ groupId }) => groupId === observer.entityId)!,
    ],
    surfaceAssignments: [
      ...matchedGroups.flatMap(({ assignments }) => assignments),
      { entityId: observer.entityId, supportId: RAISED_DECK_GROUND_ID },
    ],
  };
}

export const STAIR_GROUP_DECK_DESTINATION = { x: 0, z: 0.6 } as const;
export const STAIR_GROUP_GROUND_DESTINATION = { x: -2.35, z: -11.25 } as const;

/** A staged four-person climb, with an optional friendly group ready to descend. */
export function createRaisedDeckStairGroupsScenario(exchange = false): Scenario {
  const scenario = createRaisedDeckGroupsScenario();
  scenario.scenarioId = exchange ? 'raised-deck-stair-exchange' : 'raised-deck-stair-climb';
  if (!exchange) {
    const waiting = new Set(
      scenario.groups.find(({ groupId }) => groupId === RAISED_DECK_PLATFORM_GROUP_ID)!.memberIds,
    );
    scenario.entities = scenario.entities.filter(({ entityId }) => !waiting.has(entityId));
    scenario.groups = scenario.groups.filter(
      ({ groupId }) => groupId !== RAISED_DECK_PLATFORM_GROUP_ID,
    );
    scenario.surfaceAssignments = scenario.surfaceAssignments!.filter(
      ({ entityId }) => !waiting.has(entityId),
    );
  }
  for (const entity of scenario.entities) {
    if (entity.entityId === RAISED_DECK_HILL_OBSERVER_ID)
      entity.positionMeters = { x: 8, y: 0, z: 8 };
    else if (entity.positionMeters.y === 0)
      entity.positionMeters = {
        ...entity.positionMeters,
        x: entity.positionMeters.x - 1.25,
        z: entity.positionMeters.z - 13,
      };
  }
  return scenario;
}
