import type {
  EnvironmentDefinition,
  EnvironmentForcing,
  Scenario,
  Terrain,
} from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { WEATHER_RULESET_ID } from './rulesets.js';
import { createFordScenario } from './terrainScenario.js';

export const WEATHER_PRESETS = ['daylight', 'front', 'night'] as const;
export type WeatherPreset = (typeof WEATHER_PRESETS)[number];

const DAYLIGHT: EnvironmentForcing = {
  illuminanceLux: 24_000,
  meteorologicalOpticalRangeMeters: 8_000,
  rainMillimetersPerHour: 0,
  relativeHumidityFraction: 0.55,
  windMetersPerSecond: { x: 1, z: 0 },
};

export function createWeatherDefinition(preset: WeatherPreset): EnvironmentDefinition {
  switch (preset) {
    case 'daylight':
      return {
        initialWetnessFraction: 0,
        keyframes: [{ tick: 0, forcing: structuredClone(DAYLIGHT) }],
      };
    case 'night':
      return {
        initialWetnessFraction: 0.12,
        keyframes: [
          {
            tick: 0,
            forcing: {
              ...DAYLIGHT,
              illuminanceLux: 0.015,
              relativeHumidityFraction: 0.72,
              windMetersPerSecond: { x: -0.5, z: 0.1 },
            },
          },
        ],
      };
    case 'front': {
      const obscured: EnvironmentForcing = {
        illuminanceLux: 1_800,
        meteorologicalOpticalRangeMeters: 19,
        rainMillimetersPerHour: 32,
        relativeHumidityFraction: 0.98,
        windMetersPerSecond: { x: 4.5, z: 1.5 },
      };
      return {
        initialWetnessFraction: 0.38,
        keyframes: [
          {
            tick: 0,
            forcing: {
              ...DAYLIGHT,
              meteorologicalOpticalRangeMeters: 140,
              relativeHumidityFraction: 0.8,
              windMetersPerSecond: { x: 2, z: 0.2 },
            },
          },
          { tick: 72, forcing: structuredClone(obscured) },
          { tick: 390, forcing: obscured },
          {
            tick: 660,
            forcing: {
              ...obscured,
              illuminanceLux: 4_000,
              meteorologicalOpticalRangeMeters: 120,
              rainMillimetersPerHour: 18,
              windMetersPerSecond: { x: 2.7, z: 0.4 },
            },
          },
          { tick: 1_500, forcing: structuredClone(DAYLIGHT) },
        ],
      };
    }
  }
}

/** The same stationary opponents compare clear, foggy, rainy and moonlit sight. */
export function createWeatherScenario(preset: WeatherPreset = 'front'): Scenario {
  const source = createPerceptionScenario();
  const bounds = { minX: -26, maxX: 26, minZ: -26, maxZ: 26 };
  const cellsX = 26;
  const cellsZ = 26;
  const terrain: Terrain = {
    cellsX,
    cellsZ,
    heightsMeters: Array((cellsX + 1) * (cellsZ + 1)).fill(0),
    cells: Array.from({ length: cellsX * cellsZ }, (_, index) => {
      const x = 2 * (index % cellsX) + bounds.minX + 1;
      const z = 2 * Math.floor(index / cellsX) + bounds.minZ + 1;
      if (Math.abs(x) > 16 && Math.abs(z) < 14) return { surface: 'earth', vegetation: 'scrub' };
      if (x < -3 && x > -14 && z > -12 && z < 20) return { surface: 'mud' };
      return { surface: 'grass' };
    }),
  };
  return {
    ...source,
    scenarioId: `weather-meadow-${preset}`,
    rulesetId: WEATHER_RULESET_ID,
    seed: 130_190,
    terrain,
    environment: createWeatherDefinition(preset),
    arenaBoundsMeters: bounds,
    obstacles: [],
    entities: source.entities.map((entity) => ({
      ...entity,
      positionMeters: { ...entity.positionMeters, z: entity.factionId === 'reed' ? 8 : -11 },
    })),
  };
}

export function createWeatherFordScenario(preset: WeatherPreset = 'front'): Scenario {
  return {
    ...createFordScenario(),
    scenarioId: `reedwater-weather-${preset}`,
    rulesetId: WEATHER_RULESET_ID,
    environment: createWeatherDefinition(preset),
  };
}
