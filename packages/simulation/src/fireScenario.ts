import type { FirePatchDefinition, Scenario } from '../../contracts/src/index.js';
import { FIRE_RULESET_ID } from './rulesets.js';
import { createWeatherScenario } from './weatherScenario.js';

export const FIRE_PRESETS = ['dry', 'wet', 'night'] as const;
export type FirePreset = (typeof FIRE_PRESETS)[number];

/** A line can abandon the exposed ground while a separate reserve holds the safe flank. */
export function createFireScenario(preset: FirePreset = 'dry'): Scenario {
  const scenario = createWeatherScenario(preset === 'night' ? 'night' : 'daylight');
  const moisture = preset === 'wet' ? 0.84 : 0.08;
  const fuel = (
    patch: Omit<FirePatchDefinition, 'initialFuelFraction' | 'initialMoistureFraction'>,
  ): FirePatchDefinition => ({
    ...patch,
    initialFuelFraction: 0.94,
    initialMoistureFraction: moisture,
  });
  scenario.environment!.keyframes[0].forcing.windMetersPerSecond = { x: 1.5, z: 0.4 };
  if (preset === 'wet') {
    scenario.environment!.initialWetnessFraction = 0.8;
    scenario.environment!.keyframes[0].forcing.rainMillimetersPerHour = 48;
    scenario.environment!.keyframes[0].forcing.relativeHumidityFraction = 1;
  }
  for (const entity of scenario.entities) {
    if (entity.factionId === 'reed') entity.condition!.morale = 0.6;
  }
  const lookouts = Array.from({ length: 4 }, (_, index) => {
    const template = structuredClone(
      scenario.entities.find(({ factionId }) => factionId === 'hill')!,
    );
    return {
      ...template,
      entityId: `reed-lookout-${index + 1}`,
      factionId: 'reed',
      positionMeters: { x: (index - 1.5) * 0.85 + 9, y: 0, z: 14 },
      facingRadians: Math.PI,
    };
  });
  return {
    ...scenario,
    scenarioId: `ember-meadow-${preset}`,
    rulesetId: FIRE_RULESET_ID,
    seed: 130_191,
    entities: [...scenario.entities, ...lookouts],
    groups: [
      ...scenario.groups,
      {
        groupId: 'reed-lookouts',
        factionId: 'reed',
        memberIds: lookouts.map(({ entityId }) => entityId),
      },
    ],
    skirmish: { ...scenario.skirmish!, aiFactionIds: ['hill'] },
    fire: {
      patches: [
        fuel({
          patchId: 'reed-heap',
          positionMeters: { x: 0, z: 5.5 },
          radiusMeters: 3,
          materialId: 'timber',
          ignitionTick: 0,
        }),
        {
          ...fuel({
            patchId: 'meadow-west',
            positionMeters: { x: -4.4, z: 6.7 },
            radiusMeters: 1.7,
            materialId: 'grass',
          }),
          initialFuelFraction: 0.12,
        },
        fuel({
          patchId: 'meadow-center',
          positionMeters: { x: 2.8, z: 2.2 },
          radiusMeters: 2,
          materialId: 'brush',
        }),
        fuel({
          patchId: 'hill-chaff',
          positionMeters: { x: 0.5, z: -7.5 },
          radiusMeters: 2,
          materialId: 'grass',
          ignitionTick: 45,
        }),
      ],
    },
  };
}
