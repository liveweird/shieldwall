import type { GroundPointMeters, Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { TERRAIN_GATES_RULESET_ID, TERRAIN_GATES_V2_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const TERRAIN_GATE_LAYOUTS = ['narrow', 'wide', 'single'] as const;
export type TerrainGateLayout = (typeof TERRAIN_GATE_LAYOUTS)[number];

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const LINES = [
  {
    groupId: 'reed-north-line',
    x: -0.9,
    startZ: 8,
    facingRadians: Math.PI,
    destinationMeters: { x: -0.9, z: -8 },
  },
  {
    groupId: 'reed-south-line',
    x: 0.9,
    startZ: -8,
    facingRadians: 0,
    destinationMeters: { x: 0.9, z: 8 },
  },
] as const;

export function terrainGateOrders(): readonly {
  readonly groupId: string;
  readonly destinationMeters: GroundPointMeters;
}[] {
  return LINES.map(({ groupId, destinationMeters }) => ({ groupId, destinationMeters }));
}

/** A public shallow strip across a river, with friendly lines approaching from both banks. */
export function createTerrainGateScenario(layout: TerrainGateLayout = 'narrow'): Scenario {
  const base = createPerceptionScenario();
  const footman = base.entities.find(({ factionId }) => factionId === 'hill')!;
  const singleLane = layout === 'single';
  const middleX = singleLane ? 0.4 : 0;
  const halfLevelBed = layout === 'wide' ? 4.5 : singleLane ? 0.4 : 0.7;
  const bankRun = singleLane ? 0.65 : 2.1;
  const terrain = sampleTerrain(
    BOUNDS,
    singleLane ? 40 : 64,
    64,
    (x, z) => {
      const deepBedFraction = Math.min(
        1,
        Math.max(0, (Math.abs(x - middleX) - halfLevelBed) / bankRun),
      );
      const channelFraction = Math.min(1, Math.max(0, (4 - Math.abs(z)) / 2.75));
      const bed = -0.16 - 1.26 * deepBedFraction;
      return 0.2 + (bed - 0.2) * channelFraction;
    },
    (_x, z) =>
      Math.abs(z) < 4 ? { surface: 'stone', waterSurfaceMeters: 0 } : { surface: 'grass' },
  );
  const groups = LINES.map(({ groupId, facingRadians }) => ({
    groupId,
    factionId: 'reed',
    memberIds: Array.from({ length: 2 }, (_, index) => `${groupId}-${index + 1}`),
    initialFormation: { filesPerRank: 2, facingRadians },
    initialFormationSpacing: 'authored' as const,
  }));
  const entities: Scenario['entities'] = LINES.flatMap(({ x, startZ, facingRadians }, groupIndex) =>
    groups[groupIndex].memberIds.map((entityId, index) => ({
      ...structuredClone(footman),
      entityId,
      factionId: 'reed',
      positionMeters: { x: x + (index - 0.5) * 0.85, y: 0.2, z: startZ },
      facingRadians,
    })),
  );
  entities.push({
    ...structuredClone(footman),
    entityId: 'hill-bank-sentry',
    positionMeters: { x: 13, y: 0.2, z: -11 },
    facingRadians: Math.PI,
  });
  return applyTerrain(
    {
      ...base,
      scenarioId: `shallow-crossing-${layout}`,
      rulesetId: singleLane ? TERRAIN_GATES_V2_RULESET_ID : TERRAIN_GATES_RULESET_ID,
      seed: 130_801,
      arenaBoundsMeters: BOUNDS,
      contactPolicy: 'line-of-sight',
      entities,
      groups: [
        ...groups,
        { groupId: 'hill-bank-watch', factionId: 'hill', memberIds: ['hill-bank-sentry'] },
      ],
      obstacles: [],
      skirmish: { ...base.skirmish!, aiFactionIds: [], timeLimitTicks: 3_600 },
    },
    terrain,
  );
}
