import { describe, expect, it } from 'vitest';

import type {
  EnvironmentDefinition,
  EnvironmentForcing,
} from '../../packages/contracts/src/index.js';
import {
  effectiveOpticalRangeMeters,
  EnvironmentSystem,
  footingSnowCoverFraction,
  snowCoverFraction,
  weatherDispersionScale,
} from '../../packages/simulation/src/environment.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

const DAYLIGHT = createWeatherDefinition('daylight').keyframes[0].forcing;

function forcing(
  snowfallMillimetersPerHour: number,
  meteorologicalOpticalRangeMeters = 1_000,
): EnvironmentForcing {
  return {
    ...DAYLIGHT,
    meteorologicalOpticalRangeMeters,
    rainMillimetersPerHour: 0,
    snowfallMillimetersPerHour,
  };
}

function winter(
  initialSnowDepthMillimeters: number,
  keyframes: EnvironmentDefinition['keyframes'],
): EnvironmentDefinition {
  return { initialWetnessFraction: 0, initialSnowDepthMillimeters, keyframes };
}

function advance(system: EnvironmentSystem, throughTick: number) {
  for (let tick = 1; tick <= throughTick; tick += 1) system.advance(tick);
  return system.current;
}

describe('L09 authoritative winter environment', () => {
  it('keeps dry legacy fields absent and settled snow exact', () => {
    const legacy = new EnvironmentSystem(
      { initialWetnessFraction: 0, keyframes: [{ tick: 0, forcing: DAYLIGHT }] },
      20,
    );
    expect(legacy.current).not.toHaveProperty('snowDepthMillimeters');
    expect(legacy.current.forcing).not.toHaveProperty('snowfallMillimetersPerHour');
    legacy.advance(1);
    expect(legacy.current).not.toHaveProperty('snowDepthMillimeters');
    expect(legacy.current.forcing).not.toHaveProperty('snowfallMillimetersPerHour');

    const settled = new EnvironmentSystem(winter(12, [{ tick: 0, forcing: forcing(0) }]), 60);
    expect(settled.current.snowDepthMillimeters).toBe(12);
    expect(advance(settled, 60).snowDepthMillimeters).toBe(12);
    expect(snowCoverFraction(settled.current.snowDepthMillimeters)).toBe(0.6);
    expect(footingSnowCoverFraction(settled.current.snowDepthMillimeters)).toBe(0.6);
  });

  it('interpolates snowfall and integrates the current fixed-tick rate', () => {
    const system = new EnvironmentSystem(
      winter(0, [
        { tick: 0, forcing: forcing(0) },
        { tick: 10, forcing: forcing(120) },
      ]),
      20,
    );
    advance(system, 5);
    expect(system.current.forcing.snowfallMillimetersPerHour).toBe(60);
    expect(system.current.snowDepthMillimeters).toBeCloseTo(180 / (3600 * 30), 14);
    for (let tick = 6; tick <= 10; tick += 1) system.advance(tick);
    expect(system.current.forcing.snowfallMillimetersPerHour).toBe(120);
    expect(system.current.snowDepthMillimeters).toBeCloseTo(660 / (3600 * 30), 14);
  });

  it('develops smoothly, saturates at 100 mm and quantizes only derived footing cover', () => {
    const accumulating = new EnvironmentSystem(
      winter(0, [{ tick: 0, forcing: forcing(108) }]),
      100,
    );
    expect(advance(accumulating, 100).snowDepthMillimeters).toBeCloseTo(0.1, 14);

    const saturated = new EnvironmentSystem(
      winter(99.95, [{ tick: 0, forcing: forcing(120) }]),
      100,
    );
    expect(advance(saturated, 100).snowDepthMillimeters).toBe(100);
    expect(snowCoverFraction(undefined)).toBe(0);
    expect(snowCoverFraction(-4)).toBe(0);
    expect(snowCoverFraction(25)).toBe(1);
    expect(footingSnowCoverFraction(undefined)).toBe(0);
    expect(footingSnowCoverFraction(10.21)).toBe(0.52);
    expect(snowCoverFraction(10.21)).toBe(0.5105000000000001);
  });

  it('derives falling-snow optical range and reuses it in sight and fog dispersion', () => {
    expect(effectiveOpticalRangeMeters(DAYLIGHT)).toBe(DAYLIGHT.meteorologicalOpticalRangeMeters);
    expect(effectiveOpticalRangeMeters(forcing(0, 777))).toBe(777);
    expect(effectiveOpticalRangeMeters(forcing(12, 1_000))).toBe(180);
    expect(effectiveOpticalRangeMeters(forcing(120, 10))).toBe(10);

    const settled = new EnvironmentSystem(winter(20, [{ tick: 0, forcing: forcing(0) }]), 1)
      .current;
    const lightSnow = new EnvironmentSystem(winter(20, [{ tick: 0, forcing: forcing(30) }]), 1)
      .current;
    const heavySnow = new EnvironmentSystem(winter(20, [{ tick: 0, forcing: forcing(120) }]), 1)
      .current;
    expect(settled.ambientSightRangeMeters).toBe(80);
    expect(lightSnow.ambientSightRangeMeters).toBeLessThan(80);
    expect(heavySnow.ambientSightRangeMeters).toBeLessThan(lightSnow.ambientSightRangeMeters);
    expect(weatherDispersionScale(settled)).toBe(1);
    expect(weatherDispersionScale(lightSnow)).toBeGreaterThan(1);
    expect(weatherDispersionScale(heavySnow)).toBeGreaterThan(weatherDispersionScale(lightSnow));
  });
});
