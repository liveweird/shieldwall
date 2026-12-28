import {
  TICK_HZ,
  type EnvironmentDefinition,
  type EnvironmentForcing,
  type ObservedEnvironment,
} from '../../contracts/src/index.js';

export const MAXIMUM_AMBIENT_SIGHT_METERS = 80;
const WETTING_DEPTH_MILLIMETERS = 1.5;
const DRYING_RATE_PER_SECOND = 0.0014;
const SECONDS_PER_HOUR = 3600;
const FOOTING_WETNESS_STEPS = 50;
const FOOTING_SNOW_STEPS = 50;
const FULL_SNOW_COVER_MILLIMETERS = 20;
const SNOW_OPTICAL_RANGE_RATE_PRODUCT = 2160;
const MAXIMUM_SNOW_DEPTH_MILLIMETERS = 100;

function fraction(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** A bounded footing increment keeps route cost caches useful as the surface gradually wets. */
export function footingWetnessFraction(groundWetnessFraction: number): number {
  if (
    !Number.isFinite(groundWetnessFraction) ||
    groundWetnessFraction < 0 ||
    groundWetnessFraction > 1
  )
    throw new RangeError('Ground wetness fraction must be finite and between zero and one.');
  return Math.round(groundWetnessFraction * FOOTING_WETNESS_STEPS) / FOOTING_WETNESS_STEPS;
}

/** Provisional visible cover reaches one at 20 mm and remains bounded for renderer inputs. */
export function snowCoverFraction(snowDepthMillimeters: number | undefined): number {
  return snowDepthMillimeters === undefined
    ? 0
    : fraction(snowDepthMillimeters / FULL_SNOW_COVER_MILLIMETERS);
}

/** Quantize only the derived cover so authoritative depth can continue accumulating smoothly. */
export function footingSnowCoverFraction(snowDepthMillimeters: number | undefined): number {
  return (
    Math.round(snowCoverFraction(snowDepthMillimeters) * FOOTING_SNOW_STEPS) / FOOTING_SNOW_STEPS
  );
}

/** Falling snow can reduce, but never improve, the authored meteorological optical range. */
export function effectiveOpticalRangeMeters(forcing: EnvironmentForcing): number {
  const snowfall = forcing.snowfallMillimetersPerHour;
  return snowfall === undefined || snowfall === 0
    ? forcing.meteorologicalOpticalRangeMeters
    : Math.min(
        forcing.meteorologicalOpticalRangeMeters,
        SNOW_OPTICAL_RANGE_RATE_PRODUCT / snowfall,
      );
}

export function daylightFactor(illuminanceLux: number): number {
  return fraction(Math.log10(1 + illuminanceLux * 400) / 5);
}

function fogRangeFactor(meteorologicalOpticalRangeMeters: number): number {
  return fraction((meteorologicalOpticalRangeMeters * 0.67) / MAXIMUM_AMBIENT_SIGHT_METERS);
}

export function weatherDispersionScale(environment: ObservedEnvironment): number {
  const { illuminanceLux, rainMillimetersPerHour } = environment.forcing;
  const effectiveRange = effectiveOpticalRangeMeters(environment.forcing);
  return (
    1 +
    0.35 * fraction(rainMillimetersPerHour / 35) +
    0.55 * (1 - daylightFactor(illuminanceLux)) +
    0.25 * (1 - fogRangeFactor(effectiveRange))
  );
}

function freezeForcing(forcing: EnvironmentForcing): EnvironmentForcing {
  return Object.freeze({
    ...forcing,
    windMetersPerSecond: Object.freeze({ ...forcing.windMetersPerSecond }),
  });
}

function interpolateForcing(
  previous: EnvironmentForcing,
  next: EnvironmentForcing,
  progress: number,
): EnvironmentForcing {
  const blend = (from: number, to: number) => from + (to - from) * progress;
  return freezeForcing({
    illuminanceLux: blend(previous.illuminanceLux, next.illuminanceLux),
    meteorologicalOpticalRangeMeters: blend(
      previous.meteorologicalOpticalRangeMeters,
      next.meteorologicalOpticalRangeMeters,
    ),
    rainMillimetersPerHour: blend(previous.rainMillimetersPerHour, next.rainMillimetersPerHour),
    relativeHumidityFraction: blend(
      previous.relativeHumidityFraction,
      next.relativeHumidityFraction,
    ),
    windMetersPerSecond: {
      x: blend(previous.windMetersPerSecond.x, next.windMetersPerSecond.x),
      z: blend(previous.windMetersPerSecond.z, next.windMetersPerSecond.z),
    },
    ...(previous.snowfallMillimetersPerHour === undefined &&
    next.snowfallMillimetersPerHour === undefined
      ? {}
      : {
          snowfallMillimetersPerHour: blend(
            previous.snowfallMillimetersPerHour ?? 0,
            next.snowfallMillimetersPerHour ?? 0,
          ),
        }),
  });
}

function weatherSnapshot(
  forcing: EnvironmentForcing,
  groundWetnessFraction: number,
  snowDepthMillimeters?: number,
): ObservedEnvironment {
  return Object.freeze({
    forcing,
    groundWetnessFraction,
    ...(snowDepthMillimeters === undefined ? {} : { snowDepthMillimeters }),
    ambientSightRangeMeters:
      MAXIMUM_AMBIENT_SIGHT_METERS *
      Math.min(
        daylightFactor(forcing.illuminanceLux),
        fogRangeFactor(effectiveOpticalRangeMeters(forcing)),
      ),
  });
}

/** Owns one ambient conditions snapshot per advancing fixed simulation tick. */
export class EnvironmentSystem {
  private readonly keyframes: EnvironmentDefinition['keyframes'];
  private activeFrame = 0;
  private lastTick = 0;
  private snapshot: ObservedEnvironment;

  constructor(definition: EnvironmentDefinition, battleTimeLimitTicks: number) {
    if (definition.keyframes[0]?.tick !== 0)
      throw new RangeError('Environment timelines must start at battle tick zero.');
    for (const [index, frame] of definition.keyframes.entries()) {
      if (
        !Number.isSafeInteger(frame.tick) ||
        frame.tick > battleTimeLimitTicks ||
        (index > 0 && frame.tick <= definition.keyframes[index - 1].tick)
      )
        throw new RangeError(
          'Environment keyframe ticks must strictly increase within the battle time limit.',
        );
    }
    this.keyframes = definition.keyframes.map(({ tick, forcing }) => ({
      tick,
      forcing: freezeForcing(forcing),
    }));
    this.snapshot = weatherSnapshot(
      this.keyframes[0].forcing,
      definition.initialWetnessFraction,
      definition.initialSnowDepthMillimeters,
    );
  }

  get current(): ObservedEnvironment {
    return this.snapshot;
  }

  advance(tick: number): void {
    if (!Number.isSafeInteger(tick) || tick !== this.lastTick + 1)
      throw new RangeError('Environment updates must use consecutive advancing battle ticks.');
    this.lastTick = tick;
    if (this.keyframes[this.activeFrame + 1]?.tick === tick) this.activeFrame += 1;
    const from = this.keyframes[this.activeFrame];
    const next = this.keyframes[this.activeFrame + 1];
    const forcing =
      !next || from.tick === tick
        ? from.forcing
        : interpolateForcing(
            from.forcing,
            next.forcing,
            (tick - from.tick) / (next.tick - from.tick),
          );
    const wetness = this.snapshot.groundWetnessFraction;
    const rainMillimetersPerSecond = forcing.rainMillimetersPerHour / SECONDS_PER_HOUR;
    const wetting = (rainMillimetersPerSecond / WETTING_DEPTH_MILLIMETERS) * (1 - wetness);
    const windSpeed = Math.hypot(forcing.windMetersPerSecond.x, forcing.windMetersPerSecond.z);
    const drying =
      DRYING_RATE_PER_SECOND *
      wetness *
      (1 - forcing.relativeHumidityFraction) *
      (1 + 0.03 * windSpeed);
    const previousSnowDepth = this.snapshot.snowDepthMillimeters;
    const snowDepth =
      previousSnowDepth === undefined
        ? undefined
        : Math.min(
            MAXIMUM_SNOW_DEPTH_MILLIMETERS,
            previousSnowDepth +
              (forcing.snowfallMillimetersPerHour ?? 0) / SECONDS_PER_HOUR / TICK_HZ,
          );
    this.snapshot = weatherSnapshot(
      forcing,
      fraction(wetness + (wetting - drying) / TICK_HZ),
      snowDepth,
    );
  }
}
