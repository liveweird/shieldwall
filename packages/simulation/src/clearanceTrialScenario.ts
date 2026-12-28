import type { ArenaObstacle, Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { MELEE_CLEARANCE_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const CLEARANCE_TRIAL_LAYOUTS = ['open', 'posts', 'gap'] as const;
export type ClearanceTrialLayout = (typeof CLEARANCE_TRIAL_LAYOUTS)[number];
export const CLEARANCE_STATIONS = [
  { kind: 'spear', groupId: 'reed-clearance-spear', x: -8 },
  { kind: 'sword', groupId: 'reed-clearance-sword', x: 0 },
  { kind: 'axe', groupId: 'reed-clearance-axe', x: 8 },
] as const;
const BOUNDS = { minX: -16, maxX: 16, minZ: -9, maxZ: 11 };

/** One attack lane per weapon, with an irregular rank behind each Reed and Hill lead. */
export function createClearanceTrialScenario(layout: ClearanceTrialLayout = 'posts'): Scenario {
  const { entities: source, factionIds, skirmish, tickHz } = createPerceptionScenario();
  const template = source.find(({ factionId }) => factionId === 'hill')!;
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const obstacles: ArenaObstacle[] = [];
  const reedPositions = [
    { x: 0, z: 0 },
    { x: -0.75, z: -0.84 },
    { x: 0.84, z: -1.02 },
    { x: 0.15, z: -1.63 },
  ] as const;
  const hillPositions = [
    { x: 0, z: 0.86 },
    { x: -0.78, z: 2 },
    { x: 0.93, z: 2.26 },
    { x: -0.11, z: 2.91 },
  ] as const;
  for (const station of CLEARANCE_STATIONS) {
    for (const factionId of factionIds) {
      const reed = factionId === 'reed';
      const facingRadians = reed ? 0 : Math.PI;
      const positions = reed ? reedPositions : hillPositions;
      const members = positions.map((point, index) => {
        const entityId = `${factionId}-clearance-${station.kind}-${index + 1}`;
        entities.push({
          ...structuredClone(template),
          entityId,
          factionId,
          positionMeters: { x: station.x + point.x, y: 0, z: point.z },
          facingRadians: !reed && index === 0 ? 0 : facingRadians,
          equipment: {
            weaponProfileId: reed ? `norse-${station.kind}` : 'norse-spear',
            shieldProfileId: 'norse-round-shield',
          },
        });
        return entityId;
      });
      const groupId = reed ? station.groupId : `hill-clearance-${station.kind}`;
      groups.push({ groupId, factionId, memberIds: [members[0]] });
      groups.push({ groupId: `${groupId}-rank`, factionId, memberIds: members.slice(1) });
    }
    if (layout !== 'open' && (layout !== 'gap' || station.kind !== 'axe')) {
      obstacles.push({
        obstacleId: `clearance-${station.kind}-post`,
        boundsMeters: { minX: station.x + 0.65, maxX: station.x + 0.97, minZ: 0.3, maxZ: 0.68 },
        heightMeters: 1.75,
      });
    }
  }
  return {
    schemaVersion: 1,
    scenarioId: `clearance-trial-${layout}`,
    rulesetId: MELEE_CLEARANCE_RULESET_ID,
    seed: 131_301,
    tickHz,
    arenaBoundsMeters: BOUNDS,
    factionIds,
    entities,
    groups,
    obstacles,
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      BOUNDS,
      32,
      20,
      () => 0,
      (_x, z) => ({ surface: z > -0.25 && z < 0.75 ? 'earth' : 'grass' }),
    ),
    skirmish: { ...skirmish!, aiFactionIds: [], timeLimitTicks: 1_200 },
  };
}
