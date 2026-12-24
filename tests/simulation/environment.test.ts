import { describe, expect, it } from 'vitest';
import type {
  EnvironmentDefinition,
  EnvironmentForcing,
} from '../../packages/contracts/src/index.js';
import {
  EnvironmentSystem,
  footingWetnessFraction,
  weatherDispersionScale,
} from '../../packages/simulation/src/environment.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

const daylight = createWeatherDefinition('daylight').keyframes[0].forcing;

function constant(forcing: EnvironmentForcing, initialWetnessFraction = 0): EnvironmentDefinition {
  return { initialWetnessFraction, keyframes: [{ tick: 0, forcing }] };
}

function advance(system: EnvironmentSystem, throughTick: number) {
  for (let tick = 1; tick <= throughTick; tick++) system.advance(tick);
  return system.current;
}

describe('S19 authoritative ambient environment', () => {
  it('initializes without integrating, interpolates every component and holds exact endpoints', () => {
    const wind = { x: -3, z: 2 };
    const storm = {
      ...daylight,
      illuminanceLux: 30,
      meteorologicalOpticalRangeMeters: 35,
      rainMillimetersPerHour: 24,
      relativeHumidityFraction: 0.9,
      windMetersPerSecond: wind,
    };
    const authored = {
      initialWetnessFraction: 0.22,
      keyframes: [
        { tick: 0, forcing: daylight },
        { tick: 10, forcing: storm },
      ],
    };
    const system = new EnvironmentSystem(authored, 20);
    expect(system.current).toMatchObject({
      groundWetnessFraction: 0.22,
      ambientSightRangeMeters: 80,
    });
    const start = system.current;
    expect(system.current).toBe(start);
    const halfway = advance(system, 5);
    expect(halfway.forcing).toEqual({
      illuminanceLux: 12_015,
      meteorologicalOpticalRangeMeters: 4_017.5,
      rainMillimetersPerHour: 12,
      relativeHumidityFraction: 0.7250000000000001,
      windMetersPerSecond: { x: -1, z: 1 },
    });
    for (let tick = 6; tick <= 15; tick++) system.advance(tick);
    expect(system.current.forcing).toEqual(storm);
    expect(system.current.groundWetnessFraction).toBeGreaterThan(start.groundWetnessFraction);
    wind.x = 5;
    expect(system.current.forcing.windMetersPerSecond.x).toBe(-3);
    expect(() => system.advance(17)).toThrow(/consecutive/);
  });

  it('saturates in rain, dries more slowly in humidity and quantizes only exposed footing', () => {
    const wet = { ...daylight, rainMillimetersPerHour: 80, relativeHumidityFraction: 1 };
    expect(advance(new EnvironmentSystem(constant(wet, 1), 100), 100).groundWetnessFraction).toBe(
      1,
    );
    expect(
      advance(new EnvironmentSystem(constant(wet, 0), 100), 100).groundWetnessFraction,
    ).toBeGreaterThan(0.047);
    const dryAir = { ...daylight, relativeHumidityFraction: 0 };
    const humidAir = { ...daylight, relativeHumidityFraction: 0.95 };
    const drying = advance(
      new EnvironmentSystem(constant(dryAir, 0.8), 500),
      500,
    ).groundWetnessFraction;
    const humid = advance(
      new EnvironmentSystem(constant(humidAir, 0.8), 500),
      500,
    ).groundWetnessFraction;
    expect(drying).toBeLessThan(humid);
    expect(humid).toBeLessThan(0.8);
    expect(footingWetnessFraction(0.409)).toBe(0.4);
    expect(footingWetnessFraction(0.411)).toBe(0.42);
  });

  it('separately limits ambient sight and increases release error in darkness, rain, and mist', () => {
    const atmosphere = (forcing: EnvironmentForcing) =>
      new EnvironmentSystem(constant(forcing), 1).current;
    const clear = atmosphere(daylight);
    const dark = atmosphere({ ...daylight, illuminanceLux: 0.015 });
    const fog = atmosphere({ ...daylight, meteorologicalOpticalRangeMeters: 19 });
    const rain = atmosphere({ ...daylight, rainMillimetersPerHour: 35 });
    expect(clear.ambientSightRangeMeters).toBe(80);
    expect(atmosphere({ ...daylight, illuminanceLux: 0 }).ambientSightRangeMeters).toBe(0);
    expect(dark.ambientSightRangeMeters).toBeLessThan(20);
    expect(fog.ambientSightRangeMeters).toBeCloseTo(12.73, 8);
    expect(rain.ambientSightRangeMeters).toBe(80);
    expect(weatherDispersionScale(clear)).toBe(1);
    expect(weatherDispersionScale(rain)).toBeCloseTo(1.35, 8);
    expect(weatherDispersionScale(dark)).toBeGreaterThan(1.4);
    expect(weatherDispersionScale(fog)).toBeGreaterThan(1.2);
  });
});
