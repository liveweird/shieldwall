import type { GroundPointMeters, HeadlessRun } from '../../packages/contracts/src/index.js';
import { shiftingTrafficRun } from '../../packages/simulation/src/headless.js';
import { TERRAIN_GATES_V6_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

export function naturalTrafficRun(workload: 'dense' | 'double', current = true): HeadlessRun {
  const run = shiftingTrafficRun('convoy');
  if (workload === 'double') run.finalTick = 3_000;
  const scenario = run.scenario;
  if (current) scenario.rulesetId = TERRAIN_GATES_V6_RULESET_ID;
  scenario.scenarioId = `shifting-natural-${workload}-${current ? 'v6' : 'v5'}`;
  const bounds = { minX: -32, maxX: 32, minZ: -20, maxZ: 20 };
  const shallow = (i: number, j: number) => {
    const z = j + bounds.minZ;
    const x = i + bounds.minX;
    if (workload === 'dense') return z < -5 || z >= 3 || Math.abs(x - (z + 1)) <= 1;
    if (z >= -12 && z < -5) return Math.abs(x - (z + 9)) <= 1;
    if (z >= 2 && z < 9) return Math.abs(x - (z - 5)) <= 1;
    return true;
  };
  scenario.arenaBoundsMeters = bounds;
  scenario.terrain = sampleTerrain(
    bounds,
    64,
    40,
    (x, z) => {
      const col = x - bounds.minX;
      const row = z - bounds.minZ;
      return [row - 1, row].some((j) => [col - 1, col].some((i) => shallow(i, j))) ? 0 : -1.5;
    },
    () => ({ surface: 'stone', waterSurfaceMeters: 0 }),
  );
  scenario.obstacles = [];
  if (workload === 'double') {
    for (const entity of scenario.entities) {
      if (entity.factionId === 'hill') entity.positionMeters.z = 18.5;
      if (entity.entityId.startsWith('reed-north')) entity.positionMeters.z = 15.5;
      if (entity.entityId.startsWith('reed-south-line')) entity.positionMeters.z = -15.5;
      if (entity.entityId.startsWith('reed-south-followers')) entity.positionMeters.z = -17.5;
    }
  }
  const addGroup = (
    groupId: string,
    count: number,
    center: GroundPointMeters,
    destination: GroundPointMeters,
  ) => {
    const memberIds = Array.from({ length: count }, (_, index) => {
      const entityId = `${groupId}-${index + 1}`;
      const template = scenario.entities[0];
      scenario.entities.push({
        ...structuredClone(template),
        entityId,
        positionMeters: {
          x: center.x + ((index % 4) - 1.5) * 0.85,
          y: 0,
          z: center.z + Math.floor(index / 4) * 0.85,
        },
      });
      return entityId;
    });
    scenario.groups.push({ groupId, factionId: 'reed', memberIds });
    run.commands!.push({
      receivedTick: 10,
      boundFactionId: 'reed',
      command: {
        schemaVersion: 1,
        battleId: run.battleId,
        commandId: `move-${groupId}`,
        groupId,
        issuerFactionId: 'reed',
        groupRevision: 1,
        order: { kind: 'move', destinationMeters: destination },
      },
    });
  };
  if (workload === 'dense') {
    for (const [index, count] of [...Array(16).fill(12), 1].entries()) {
      const bank = index < 8 ? 1 : -1;
      const row = Math.floor((index % 8) / 4);
      const column = index % 4;
      const center = { x: [-27, -16, 15, 23][column], z: (11 + row * 5) * bank };
      if (index === 16) center.x = 30;
      addGroup(`reed-wing-${index}`, count, center, {
        x: center.x + (index === 16 ? -1 : 4),
        z: center.z,
      });
    }
  } else addGroup('reed-center-line', 2, { x: 8, z: -2 }, { x: 4, z: -17 });
  return run;
}
