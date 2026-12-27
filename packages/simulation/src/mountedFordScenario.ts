import type { Scenario } from '../../contracts/src/index.js';
import { createMountedScenario, MOUNTED_TARGET } from './mountedScenario.js';
import { MOUNTED_FORD_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const MOUNTED_FORD_TARGET = MOUNTED_TARGET;
export const MOUNTED_FORD_FOOT_GROUP_ID = 'reed-foot';

function channelDepth(x: number): number {
  if (x < -4) return 0.33 + 0.43 * Math.max(0, (x + 8) / 4);
  return 0.76 + 0.48 * Math.min(1, Math.max(0, (x - 4) / 4));
}

/** A western foot ford, a central mounted shelf and a deeper eastern channel. */
export function createMountedFordScenario(): Scenario {
  const source = createMountedScenario();
  const terrain = sampleTerrain(
    source.arenaBoundsMeters,
    36,
    32,
    (x, z) => -channelDepth(x) * Math.max(0, Math.min(1, (7 - Math.abs(z)) / 5)),
    (_x, z) =>
      Math.abs(z) < 7 ? { surface: 'stone', waterSurfaceMeters: 0 } : { surface: 'grass' },
  );
  const [rider, opponent] = source.entities;
  rider.positionMeters = { x: -1.6, y: 0, z: 10.65 };
  const foot = {
    ...structuredClone(rider),
    entityId: 'reed-foot-1',
    capabilities: ['group-movement' as const],
    positionMeters: { x: 3, y: 0, z: 11 },
  };
  opponent.positionMeters = { x: 12, y: 0, z: -12 };
  const [brush] = source.fire!.patches;
  delete brush.ignitionTick;
  return applyTerrain(
    {
      ...source,
      scenarioId: 'mounted-ford',
      rulesetId: MOUNTED_FORD_RULESET_ID,
      seed: 91_001,
      entities: [rider, foot, opponent],
      groups: [
        ...source.groups,
        { groupId: MOUNTED_FORD_FOOT_GROUP_ID, factionId: 'reed', memberIds: [foot.entityId] },
      ],
    },
    terrain,
  );
}
