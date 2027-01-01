import type { Scenario } from '../../contracts/src/index.js';
import { createStructureScenario } from './structureScenario.js';

export const FIRE_LIGHTING_PRESETS = ['day', 'dusk', 'night'] as const;
export type FireLightingPreset = (typeof FIRE_LIGHTING_PRESETS)[number];

const AMBIENT_ILLUMINANCE_LUX: Readonly<Record<FireLightingPreset, number>> = {
  day: 24_000,
  dusk: 2,
  night: 0.015,
};

/** The same two visible fires and crossing rank under three constant ambient light levels. */
export function createFireLightingScenario(preset: FireLightingPreset = 'day'): Scenario {
  const scenario = createStructureScenario('dry');
  scenario.environment!.keyframes[0].forcing.illuminanceLux = AMBIENT_ILLUMINANCE_LUX[preset];
  const crossing = scenario.groups.find(({ groupId }) => groupId === 'reed-crossing')!;
  for (const entity of scenario.entities) {
    if (crossing.memberIds.includes(entity.entityId)) entity.positionMeters.z = 6;
  }
  const gateFuel = scenario.fire!.patches[0];
  gateFuel.positionMeters.z = 2.45;
  gateFuel.ignitionTick = 0;
  scenario.fire!.patches.push({
    patchId: 'west-stubble',
    positionMeters: { x: -2.15, z: 3.15 },
    radiusMeters: 1.65,
    materialId: 'grass',
    initialFuelFraction: 0.045,
    initialMoistureFraction: 0.07,
    ignitionTick: 0,
  });
  scenario.scenarioId = `timber-gate-lighting-${preset}`;
  return scenario;
}
