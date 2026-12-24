import type { Scenario } from '../../contracts/src/index.js';
import { STRUCTURES_RULESET_ID } from './rulesets.js';
import { createWeatherScenario } from './weatherScenario.js';

export const STRUCTURE_PRESETS = ['dry', 'wet'] as const;
export type StructurePreset = (typeof STRUCTURE_PRESETS)[number];

/** A timber gate interrupts a low stone line, with longer approaches around either end. */
export function createStructureScenario(preset: StructurePreset = 'dry'): Scenario {
  const scenario = createWeatherScenario('daylight');
  const wet = preset === 'wet';
  const environment = scenario.environment!;
  environment.initialWetnessFraction = wet ? 0.8 : 0;
  const forcing = environment.keyframes[0].forcing;
  forcing.relativeHumidityFraction = wet ? 1 : 0.43;
  forcing.rainMillimetersPerHour = wet ? 48 : 0;
  forcing.windMetersPerSecond = { x: 2.4, z: 0.2 };

  const bow = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
  const infantry = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const { groupId, factionId, x, z, archers } of [
    { groupId: 'reed-crossing', factionId: 'reed', x: -0.5, z: 10, archers: false },
    { groupId: 'reed-cover', factionId: 'reed', x: -8.5, z: 13, archers: true },
    { groupId: 'hill-screen', factionId: 'hill', x: 0.5, z: -13, archers: false },
    { groupId: 'hill-reserve', factionId: 'hill', x: 10.5, z: -11, archers: true },
  ]) {
    const facingRadians = factionId === 'reed' ? Math.PI : 0;
    const memberIds: string[] = [];
    for (let index = 0; index < 4; index++) {
      const warrior = structuredClone(archers ? bow : infantry);
      warrior.entityId = `${groupId}-${index + 1}`;
      warrior.factionId = factionId;
      warrior.positionMeters = { x: x + index - 1.5, y: 0, z };
      warrior.facingRadians = facingRadians;
      warrior.leadershipExpertise = index === 1 ? 0.75 : 0;
      if (index === 1) warrior.leadershipRoleId = 'norse-retinue-leader';
      if (warrior.ammunition) warrior.ammunition.arrowsRemaining = 12;
      entities.push(warrior);
      memberIds.push(warrior.entityId);
    }
    groups.push({
      groupId,
      factionId,
      memberIds,
      initialFormation: { filesPerRank: 4, facingRadians },
    });
  }

  return {
    ...scenario,
    scenarioId: `timber-gate-${preset}`,
    rulesetId: STRUCTURES_RULESET_ID,
    seed: 130_192,
    entities,
    groups,
    obstacles: [
      {
        obstacleId: 'western-stone-wall',
        boundsMeters: { minX: -13, maxX: -3.2, minZ: -1.2, maxZ: 1.2 },
        heightMeters: 1.15,
      },
      {
        obstacleId: 'timber-gate',
        boundsMeters: { minX: -3.2, maxX: 3.2, minZ: -1.2, maxZ: 1.2 },
        heightMeters: 2.65,
      },
      {
        obstacleId: 'eastern-stone-wall',
        boundsMeters: { minX: 3.2, maxX: 13, minZ: -1.2, maxZ: 1.2 },
        heightMeters: 1.15,
      },
    ],
    structures: [
      { obstacleId: 'timber-gate', fuelPatchId: 'gate-timber', integritySecondsAtFullFlame: 3.5 },
    ],
    fire: {
      patches: [
        {
          patchId: 'gate-timber',
          positionMeters: { x: 2.15, z: -2.45 },
          radiusMeters: 1.2,
          materialId: 'timber',
          initialFuelFraction: 0.11,
          initialMoistureFraction: wet ? 0.84 : 0.07,
          ignitionTick: 45,
        },
      ],
    },
    skirmish: { ...scenario.skirmish!, aiFactionIds: ['hill'], breakGraceTicks: 150 },
  };
}
