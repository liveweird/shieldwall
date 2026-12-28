import type { Scenario } from '../../contracts/src/index.js';
import { createMountedScenario, MOUNTED_TARGET } from './mountedScenario.js';
import { MOUNTED_FORD_CURRENT_RULESET_ID, MOUNTED_FORD_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const MOUNTED_FORD_TARGET = MOUNTED_TARGET;
export const MOUNTED_FORD_FOOT_GROUP_ID = 'reed-foot';
export const MOUNTED_FORD_CURRENT_PRESETS = ['still', 'moderate', 'strong'] as const;
export type MountedFordCurrentPreset = (typeof MOUNTED_FORD_CURRENT_PRESETS)[number];

const CURRENT_METERS_PER_SECOND: Readonly<Record<MountedFordCurrentPreset, number>> = {
  still: 0,
  moderate: 0.25,
  strong: 0.85,
};

function channelDepth(x: number): number {
  if (x < -4) return 0.33 + 0.43 * Math.max(0, (x + 8) / 4);
  return 0.76 + 0.48 * Math.min(1, Math.max(0, (x - 4) / 4));
}

/** A western foot ford, a central mounted shelf and a deeper eastern channel. */
export function createMountedFordScenario(current: MountedFordCurrentPreset = 'still'): Scenario {
  const source = createMountedScenario();
  const currentMetersPerSecond = CURRENT_METERS_PER_SECOND[current];
  const terrain = sampleTerrain(
    source.arenaBoundsMeters,
    36,
    32,
    (x, z) => -channelDepth(x) * Math.max(0, Math.min(1, (7 - Math.abs(z)) / 5)),
    (x, z) => {
      if (Math.abs(z) >= 7) return { surface: 'grass' };
      return {
        surface: 'stone',
        waterSurfaceMeters: 0,
        ...(currentMetersPerSecond > 0 && x >= -4 && x <= 4
          ? { waterCurrentMetersPerSecond: { x: currentMetersPerSecond, z: 0 } }
          : {}),
      };
    },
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
      scenarioId: current === 'still' ? 'mounted-ford' : `mounted-ford-${current}-current`,
      rulesetId: current === 'still' ? MOUNTED_FORD_RULESET_ID : MOUNTED_FORD_CURRENT_RULESET_ID,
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
