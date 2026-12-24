import {
  Color3,
  Color4,
  DirectionalLight,
  HemisphericLight,
  MeshBuilder,
  Scene,
  Vector3,
  type LinesMesh,
} from '@babylonjs/core';
import type { ArenaBoundsMeters, ObservedEnvironment } from '../../packages/contracts/src/index.js';
import { daylightFactor } from '../../packages/simulation/src/environment.js';

const RAIN_STREAKS = 72;
const RAIN_HEIGHT_METERS = 16;
const RAIN_FALL_METERS_PER_SECOND = 8;
const TICK_HZ = 30;

export interface WeatherVisualTelemetry {
  fogEndMeters: number;
  rainStreaks: number;
  rainPhase: number;
  moonlit: boolean;
}

function fraction(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function rainLines(
  tick: number,
  wind: ObservedEnvironment['forcing']['windMetersPerSecond'],
  bounds: ArenaBoundsMeters,
  active: number,
): Vector3[][] {
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const cycleTicks = Math.round((RAIN_HEIGHT_METERS / RAIN_FALL_METERS_PER_SECOND) * TICK_HZ);
  return Array.from({ length: RAIN_STREAKS }, (_, index) => {
    if (index >= active) return [Vector3.Zero(), Vector3.Zero()];
    const seedX = ((index * 37 + 11) % 101) / 100;
    const seedZ = ((index * 61 + 29) % 103) / 102;
    const ageTicks = (tick + index * 19) % cycleTicks;
    const ageSeconds = ageTicks / TICK_HZ;
    const xDrift = wind.x * (RAIN_HEIGHT_METERS / RAIN_FALL_METERS_PER_SECOND);
    const zDrift = wind.z * (RAIN_HEIGHT_METERS / RAIN_FALL_METERS_PER_SECOND);
    const xMargin = Math.min(width * 0.2, Math.abs(xDrift));
    const zMargin = Math.min(depth * 0.2, Math.abs(zDrift));
    const xOrigin = bounds.minX + (xDrift < 0 ? xMargin : 0) + seedX * Math.max(0, width - xMargin);
    const zOrigin = bounds.minZ + (zDrift < 0 ? zMargin : 0) + seedZ * Math.max(0, depth - zMargin);
    const x = xOrigin + wind.x * ageSeconds;
    const z = zOrigin + wind.z * ageSeconds;
    const y = 0.5 + RAIN_HEIGHT_METERS - RAIN_FALL_METERS_PER_SECOND * ageSeconds;
    const slant = 0.075;
    return [new Vector3(x, y, z), new Vector3(x + wind.x * slant, y - 1.15, z + wind.z * slant)];
  });
}

/** Observation-driven atmosphere: rendering never invents visibility or elapsed time. */
export class WeatherEffects {
  private rain?: LinesMesh;
  private telemetry: WeatherVisualTelemetry | null = null;
  private environment?: ObservedEnvironment;
  private weatherApplied = false;
  private readonly baseline: {
    clearColor: Color4;
    skyIntensity: number;
    skyDiffuse: Color3;
    skyGround: Color3;
    keyIntensity: number;
    keyDiffuse: Color3;
  };

  constructor(
    private readonly scene: Scene,
    private readonly sky: HemisphericLight,
    private readonly keyLight: DirectionalLight,
  ) {
    this.baseline = {
      clearColor: scene.clearColor.clone(),
      skyIntensity: sky.intensity,
      skyDiffuse: sky.diffuse.clone(),
      skyGround: sky.groundColor.clone(),
      keyIntensity: keyLight.intensity,
      keyDiffuse: keyLight.diffuse.clone(),
    };
  }

  update(
    tick: number,
    environment: ObservedEnvironment | undefined,
    bounds: ArenaBoundsMeters,
    cameraClearanceMeters: number,
    reducedEffects = false,
  ): WeatherVisualTelemetry | null {
    if (!environment) {
      if (!this.weatherApplied) return null;
      this.scene.fogMode = Scene.FOGMODE_NONE;
      this.scene.clearColor.copyFrom(this.baseline.clearColor);
      this.sky.intensity = this.baseline.skyIntensity;
      this.sky.diffuse.copyFrom(this.baseline.skyDiffuse);
      this.sky.groundColor.copyFrom(this.baseline.skyGround);
      this.keyLight.intensity = this.baseline.keyIntensity;
      this.keyLight.diffuse.copyFrom(this.baseline.keyDiffuse);
      this.rain?.setEnabled(false);
      this.environment = undefined;
      this.weatherApplied = false;
      this.telemetry = null;
      return null;
    }

    this.weatherApplied = true;
    this.environment = environment;
    const { forcing } = environment;
    const moonlit = forcing.illuminanceLux < 1;
    const dimness = daylightFactor(forcing.illuminanceLux);
    this.scene.fogColor = moonlit
      ? new Color3(0.075, 0.1, 0.16)
      : Color3.Lerp(new Color3(0.48, 0.57, 0.59), new Color3(0.66, 0.73, 0.73), dimness);
    this.scene.clearColor = new Color4(
      this.scene.fogColor.r,
      this.scene.fogColor.g,
      this.scene.fogColor.b,
      1,
    );

    this.sky.intensity = moonlit ? 0.34 : 0.35 + dimness * 0.4;
    this.sky.diffuse = moonlit ? new Color3(0.48, 0.59, 0.82) : new Color3(0.9, 0.94, 0.91);
    this.sky.groundColor = moonlit ? new Color3(0.12, 0.15, 0.2) : new Color3(0.22, 0.25, 0.2);
    this.keyLight.intensity = moonlit ? 0.44 : 0.34 + dimness * 0.58;
    this.keyLight.diffuse = moonlit ? new Color3(0.52, 0.65, 0.94) : new Color3(1, 0.94, 0.82);

    const rainStreaks = reducedEffects
      ? 0
      : Math.round(RAIN_STREAKS * fraction(forcing.rainMillimetersPerHour / 36));
    if (rainStreaks > 0) {
      const lines = rainLines(tick, forcing.windMetersPerSecond, bounds, rainStreaks);
      this.rain = MeshBuilder.CreateLineSystem(
        'observed-rain',
        this.rain ? { lines, instance: this.rain } : { lines, updatable: true },
        this.scene,
      );
      this.rain.color = moonlit ? new Color3(0.58, 0.7, 0.9) : new Color3(0.72, 0.8, 0.82);
      this.rain.alpha = 0.72;
      this.rain.isPickable = false;
    }
    this.rain?.setEnabled(rainStreaks > 0);

    const fogEndMeters = this.applyFog(cameraClearanceMeters);
    this.telemetry = {
      fogEndMeters,
      rainStreaks,
      rainPhase: reducedEffects
        ? 0
        : tick % Math.round((RAIN_HEIGHT_METERS / RAIN_FALL_METERS_PER_SECOND) * TICK_HZ),
      moonlit,
    };
    return this.telemetry;
  }

  adaptToCamera(cameraClearanceMeters: number): WeatherVisualTelemetry | null {
    if (!this.environment || !this.telemetry) return this.telemetry;
    this.telemetry = { ...this.telemetry, fogEndMeters: this.applyFog(cameraClearanceMeters) };
    return this.telemetry;
  }

  private applyFog(cameraClearanceMeters: number): number {
    const opticalRange = this.environment!.forcing.meteorologicalOpticalRangeMeters;
    const clearance = Math.max(0, cameraClearanceMeters);
    const fogEndMeters = Math.max(opticalRange, clearance + Math.min(28, opticalRange));
    this.scene.fogMode = Scene.FOGMODE_LINEAR;
    this.scene.fogStart = Math.max(1.5, clearance * 0.78, fogEndMeters * 0.16);
    this.scene.fogEnd = fogEndMeters;
    return fogEndMeters;
  }

  dispose(): void {
    this.rain?.dispose();
  }
}
