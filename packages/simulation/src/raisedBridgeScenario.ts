import type { Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import {
  RAISED_BRIDGE_COMPANIES_RULESET_ID,
  RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID,
  RAISED_BRIDGE_RANK_RULESET_ID,
  RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID,
  RAISED_BRIDGE_RANK_SIZE,
  RAISED_BRIDGE_RULESET_ID,
} from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';
import { GROUND_SUPPORT_ID } from './walkableStructure.js';

export const RAISED_BRIDGE_SCENARIO_ID = 'raised-bridge';
export const RAISED_BRIDGE_COMPANY_SCENARIO_ID = 'raised-bridge-company';
export const RAISED_BRIDGE_RANK_SCENARIO_ID = 'raised-bridge-rank';
export const RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID = 'raised-bridge-rank-waypoints';
export const RAISED_BRIDGE_RANK_NORTH_DESTINATION = { x: -6, z: 14 } as const;
export const RAISED_BRIDGE_RANK_SOUTH_DESTINATION = { x: -6, z: -14 } as const;
export const RAISED_BRIDGE_COMPANY_GROUP_ID = 'reed-bridge-company';
export const RAISED_BRIDGE_PARTNER_ID = 'reed-bridge-partner';
export const RAISED_BRIDGE_GROUND_ID = GROUND_SUPPORT_ID;
export const RAISED_BRIDGE_PLATFORM_ID = 'raised-platform';
export const RAISED_BRIDGE_SOUTH_RAMP_ID = 'bridge-south-ramp';
export const RAISED_BRIDGE_NORTH_RAMP_ID = 'bridge-north-ramp';
export const RAISED_BRIDGE_WALKER_ID = 'reed-bridge-walker';
export const RAISED_BRIDGE_WATCH_ID = 'hill-bridge-watch';
export const RAISED_BRIDGE_DECK_DESTINATION = { x: -6, z: 0 } as const;
export const RAISED_BRIDGE_NORTH_DESTINATION = { x: -6, z: 12 } as const;
export const RAISED_BRIDGE_SOUTH_DESTINATION = { x: -6, z: -12 } as const;
export const RAISED_BRIDGE_LAYOUTS = ['open', 'blocked-ford'] as const;
export type RaisedBridgeLayout = (typeof RAISED_BRIDGE_LAYOUTS)[number];

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const WATER_SURFACE_METERS = -0.25;
const DEEP_BED_METERS = -1.65;
const FORD_BED_METERS = -0.57;
const FORD_CENTER_X = 6;
const CHANNEL_HALF_WIDTH = 5;

/** Two ramps reach the suspended deck while a shallow course crosses the same river farther east. */
export function createRaisedBridgeScenario(layout: RaisedBridgeLayout = 'open'): Scenario {
  const { entities: source, factionIds, tickHz } = createPerceptionScenario();
  const reed = source.find(({ factionId }) => factionId === 'reed')!;
  const hill = source.find(({ factionId }) => factionId === 'hill')!;
  const entities: Scenario['entities'] = [
    {
      ...reed,
      entityId: RAISED_BRIDGE_WALKER_ID,
      positionMeters: { ...RAISED_BRIDGE_SOUTH_DESTINATION, y: 0 },
      facingRadians: 0,
    },
    {
      ...hill,
      entityId: RAISED_BRIDGE_WATCH_ID,
      positionMeters: { x: 12, y: 0, z: 9 },
      facingRadians: Math.PI * 1.5,
    },
  ];

  return {
    schemaVersion: 1,
    scenarioId: RAISED_BRIDGE_SCENARIO_ID,
    rulesetId: RAISED_BRIDGE_RULESET_ID,
    seed: 130_415,
    tickHz,
    arenaBoundsMeters: BOUNDS,
    factionIds,
    entities,
    groups: entities.map(({ entityId, factionId, facingRadians }) => ({
      factionId,
      groupId: entityId,
      memberIds: [entityId],
      initialFormation: { filesPerRank: 1, facingRadians },
    })),
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      BOUNDS,
      64,
      64,
      (x, z) => {
        if (Math.abs(z) >= CHANNEL_HALF_WIDTH) return 0;
        const bank = Math.min(1, (CHANNEL_HALF_WIDTH - Math.abs(z)) / 3.5);
        const ford =
          layout === 'open' ? Math.min(1, Math.max(0, (4 - Math.abs(x - FORD_CENTER_X)) / 2)) : 0;
        return bank * (DEEP_BED_METERS + (FORD_BED_METERS - DEEP_BED_METERS) * ford);
      },
      (x, z) => {
        if (Math.abs(z) < 4.5)
          return { surface: 'stone', waterSurfaceMeters: WATER_SURFACE_METERS };
        if (Math.abs(x + 6) < 1.5 || Math.abs(x - FORD_CENTER_X) < 2) return { surface: 'earth' };
        if (Math.abs(z) < 5.5) return { surface: 'mud' };
        return { surface: 'grass' };
      },
    ),
    walkableStructure: {
      platforms: [
        {
          surfaceId: RAISED_BRIDGE_PLATFORM_ID,
          boundsMeters: { minX: -7.5, maxX: -4.5, minZ: -5, maxZ: 5 },
          elevationMeters: 2.5,
          thicknessMeters: 0.25,
        },
      ],
      stairs: [
        {
          connectionId: RAISED_BRIDGE_SOUTH_RAMP_ID,
          fromSurfaceId: RAISED_BRIDGE_GROUND_ID,
          toSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
          lowerLandingMeters: { x: -6, z: -10 },
          upperLandingMeters: { x: -6, z: -5 },
          widthMeters: 2.4,
          surfaceKind: 'ramp',
        },
        {
          connectionId: RAISED_BRIDGE_NORTH_RAMP_ID,
          fromSurfaceId: RAISED_BRIDGE_GROUND_ID,
          toSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
          lowerLandingMeters: { x: -6, z: 10 },
          upperLandingMeters: { x: -6, z: 5 },
          widthMeters: 2.4,
          surfaceKind: 'ramp',
        },
      ],
    },
    surfaceAssignments: entities.map(({ entityId }) => ({
      entityId,
      supportId: RAISED_BRIDGE_GROUND_ID,
    })),
  };
}

/** A two-file rank takes the raised route between banks in one move order. */
export function createRaisedBridgeCompanyScenario(
  layout: RaisedBridgeLayout = 'blocked-ford',
): Scenario {
  const scenario = createRaisedBridgeScenario(layout);
  const watch = scenario.entities.find(({ entityId }) => entityId === RAISED_BRIDGE_WATCH_ID)!;
  const pair = [RAISED_BRIDGE_WALKER_ID, RAISED_BRIDGE_PARTNER_ID].map((entityId, index) => ({
    ...structuredClone(watch),
    entityId,
    factionId: 'reed',
    positionMeters: {
      x: RAISED_BRIDGE_SOUTH_DESTINATION.x + index - 0.5,
      y: 0,
      z: RAISED_BRIDGE_SOUTH_DESTINATION.z,
    },
    facingRadians: 0,
  }));
  return {
    ...scenario,
    scenarioId: RAISED_BRIDGE_COMPANY_SCENARIO_ID,
    rulesetId: RAISED_BRIDGE_COMPANIES_RULESET_ID,
    entities: [...pair, watch],
    groups: [
      {
        groupId: RAISED_BRIDGE_COMPANY_GROUP_ID,
        factionId: 'reed',
        memberIds: pair.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: 2, facingRadians: 0 },
      },
      scenario.groups.find(({ groupId }) => groupId === RAISED_BRIDGE_WATCH_ID)!,
    ],
    surfaceAssignments: [...pair, watch].map(({ entityId }) => ({
      entityId,
      supportId: RAISED_BRIDGE_GROUND_ID,
    })),
  };
}

/** The playable company drill opts into support-aware formation waypoints. */
export function createRaisedBridgeCompanyWaypointsScenario(
  layout: RaisedBridgeLayout = 'blocked-ford',
): Scenario {
  return {
    ...createRaisedBridgeCompanyScenario(layout),
    rulesetId: RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID,
  };
}

/** A full bank rank takes the existing ramps in single file and reforms on the far bank. */
export function createRaisedBridgeRankScenario(
  layout: RaisedBridgeLayout = 'blocked-ford',
): Scenario {
  const scenario = createRaisedBridgeCompanyScenario(layout);
  const [walker, , watch] = scenario.entities;
  const rank = Array.from({ length: RAISED_BRIDGE_RANK_SIZE }, (_, index) => ({
    ...structuredClone(walker),
    entityId: `reed-bridge-file-${index + 1}`,
    positionMeters: {
      x: RAISED_BRIDGE_RANK_SOUTH_DESTINATION.x + index - (RAISED_BRIDGE_RANK_SIZE - 1) / 2,
      y: 0,
      z: RAISED_BRIDGE_RANK_SOUTH_DESTINATION.z,
    },
  }));
  const entities = [...rank, watch];
  return {
    ...scenario,
    scenarioId: RAISED_BRIDGE_RANK_SCENARIO_ID,
    rulesetId: RAISED_BRIDGE_RANK_RULESET_ID,
    entities,
    groups: [
      {
        ...scenario.groups[0],
        memberIds: rank.map(({ entityId }) => entityId),
        initialFormation: { filesPerRank: RAISED_BRIDGE_RANK_SIZE, facingRadians: 0 },
      },
      scenario.groups[1],
    ],
    surfaceAssignments: entities.map(({ entityId }) => ({
      entityId,
      supportId: RAISED_BRIDGE_GROUND_ID,
    })),
  };
}

/** The same six-file drill with explicit ground waypoints enabled. */
export function createRaisedBridgeRankWaypointsScenario(
  layout: RaisedBridgeLayout = 'blocked-ford',
): Scenario {
  return {
    ...createRaisedBridgeRankScenario(layout),
    scenarioId: RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID,
    rulesetId: RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID,
  };
}
