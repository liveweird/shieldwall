import type {
  Identifier,
  ObservedEnvironment,
  ObservedFireEffect,
  PositionMeters,
} from '../../contracts/src/index.js';
import { MAXIMUM_AMBIENT_SIGHT_METERS } from './environment.js';
import type { FireFrame } from './fire.js';
import type { DynamicSightConditions, VisibilityGeometry, VisualFrame } from './perception.js';

interface FireSightVolume {
  readonly kind: ObservedFireEffect['kind'];
  readonly positionMeters: PositionMeters;
  readonly radiusMeters: number;
  readonly heightMeters: number;
  readonly strengthFraction: number;
}

export interface FireSightSource extends FireSightVolume {
  readonly sourceId: Identifier;
}

/** A luminous flame can be recognized through the smoke it emits. */
export function flameSmokeVolumeId(flame: FireSightSource): Identifier {
  return flame.sourceId.replace(/:flame$/, ':smoke');
}

export function fireSightSources(frame: FireFrame): readonly FireSightSource[] {
  return frame.patches.flatMap((patch) => {
    const sources: FireSightSource[] = [];
    if (patch.flameStrengthFraction > 0.015)
      sources.push({
        sourceId: `${patch.patchId}:flame`,
        kind: 'flame',
        positionMeters: patch.positionMeters,
        radiusMeters: patch.radiusMeters,
        heightMeters: patch.flameHeightMeters,
        strengthFraction: patch.flameStrengthFraction,
      });
    if (patch.smokeStrengthFraction > 0.025)
      sources.push({
        sourceId: `${patch.patchId}:smoke`,
        kind: 'smoke',
        positionMeters: patch.smokeCenterMeters,
        radiusMeters: patch.smokeRadiusMeters,
        heightMeters: patch.smokeHeightMeters,
        strengthFraction: patch.smokeStrengthFraction,
      });
    return sources;
  });
}

/** Length inside the upright smoke cylinder, over the complete three-dimensional ray. */
function smokeTraversalMeters(
  from: PositionMeters,
  to: PositionMeters,
  smoke: FireSightVolume,
): number {
  const { positionMeters: origin, radiusMeters, heightMeters } = smoke;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const x = from.x - origin.x;
  const z = from.z - origin.z;
  const aa = dx * dx + dz * dz;
  const bb = x * dx + z * dz;
  const cc = x * x + z * z - radiusMeters * radiusMeters;
  let enter = 0;
  let leave = 1;
  if (aa > 1e-12) {
    const discriminant = bb * bb - aa * cc;
    if (discriminant <= 0) return 0;
    const root = Math.sqrt(discriminant);
    enter = Math.max(enter, (-bb - root) / aa);
    leave = Math.min(leave, (-bb + root) / aa);
  } else if (cc >= 0) return 0;

  const low = origin.y;
  const high = low + heightMeters;
  if (Math.abs(dy) > 1e-9) {
    const atLow = (low - from.y) / dy;
    const atHigh = (high - from.y) / dy;
    enter = Math.max(enter, Math.min(atLow, atHigh));
    leave = Math.min(leave, Math.max(atLow, atHigh));
  } else if (from.y <= low || from.y >= high) return 0;
  return leave > enter ? (leave - enter) * Math.hypot(dx, dy, dz) : 0;
}

interface ActiveSmoke {
  readonly id: Identifier;
  readonly volume: FireSightVolume;
}

interface FireEffectAlias {
  readonly effectId: Identifier;
  readonly firstObservedTick: number;
}

function dynamicSight(
  flames: readonly FireSightVolume[],
  smoke: readonly ActiveSmoke[],
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
): DynamicSightConditions | undefined {
  if (!flames.length && !smoke.length) return undefined;
  const fogRange = Math.min(
    MAXIMUM_AMBIENT_SIGHT_METERS,
    environment.forcing.meteorologicalOpticalRangeMeters * 0.67,
  );
  return {
    sightRangeAt(subject, ambientRangeMeters) {
      if (ambientRangeMeters >= fogRange) return ambientRangeMeters;
      let range = ambientRangeMeters;
      for (const flame of flames) {
        const source = {
          ...flame.positionMeters,
          y: flame.positionMeters.y + flame.heightMeters * 0.6,
        };
        const distance = Math.hypot(
          subject.x - source.x,
          subject.y - source.y,
          subject.z - source.z,
        );
        const reach = flame.radiusMeters + 5.2 * flame.strengthFraction;
        if (distance >= reach || geometry.blocksVision(source, subject)) continue;
        const litRange = 14 + 31 * flame.strengthFraction * (1 - distance / reach);
        range = Math.max(range, Math.min(fogRange, litRange));
      }
      return range;
    },
    blocksVision(from, to, ignoredVolumeId) {
      let opticalDepth = 0;
      for (const { id, volume } of smoke) {
        if (id === ignoredVolumeId) continue;
        opticalDepth += smokeTraversalMeters(from, to, volume) * volume.strengthFraction * 1.15;
        if (opticalDepth >= 1) return true;
      }
      return false;
    },
  };
}

export function fireSightConditions(
  sources: readonly FireSightSource[],
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
) {
  return dynamicSight(
    sources.filter(({ kind }) => kind === 'flame'),
    sources
      .filter(({ kind }) => kind === 'smoke')
      .map((volume) => ({ id: volume.sourceId, volume })),
    environment,
    geometry,
  );
}

/** The commander can reason only about the fire effects contained in its own observation. */
export function observedFireSightConditions(
  effects: readonly ObservedFireEffect[],
  environment: ObservedEnvironment,
  geometry: VisibilityGeometry,
) {
  return dynamicSight(
    effects.filter(({ kind }) => kind === 'flame'),
    effects
      .filter(({ kind }) => kind === 'smoke')
      .map((volume) => ({ id: volume.effectId, volume })),
    environment,
    geometry,
  );
}

function visibleVolume(
  source: FireSightSource,
  factionId: Identifier,
  frame: VisualFrame,
): FireSightVolume | undefined {
  const {
    kind,
    positionMeters: root,
    heightMeters,
    radiusMeters,
    strengthFraction,
    sourceId,
  } = source;
  const middle = { x: root.x, y: root.y + heightMeters * 0.54, z: root.z };
  if (kind === 'flame') {
    const tip = { ...middle, y: root.y + heightMeters * 0.84 };
    const plumeId = flameSmokeVolumeId(source);
    return frame.factionSeesPoint(factionId, middle, plumeId) ||
      frame.factionSeesPoint(factionId, tip, plumeId)
      ? source
      : undefined;
  }
  if (frame.factionSeesPoint(factionId, middle, sourceId)) return source;
  // When the plume center is hidden, expose only a visible portion of the plume.
  for (const { x, z } of [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ]) {
    const visibleEdge = {
      x: middle.x + x * radiusMeters * 0.85,
      y: middle.y + heightMeters * 0.22,
      z: middle.z + z * radiusMeters * 0.85,
    };
    if (!frame.factionSeesPoint(factionId, visibleEdge, sourceId)) continue;
    return {
      kind,
      positionMeters: { ...visibleEdge, y: visibleEdge.y - heightMeters * 0.15 },
      radiusMeters: radiusMeters * 0.35,
      heightMeters: heightMeters * 0.3,
      strengthFraction,
    };
  }
  return undefined;
}

/** Current effects use faction-local aliases, without sharing fuel or source identifiers. */
export class FireObservationProjection {
  private readonly aliases = new Map<Identifier, Map<Identifier, FireEffectAlias>>();
  private readonly current = new Map<Identifier, readonly ObservedFireEffect[]>();

  capture(
    frame: VisualFrame,
    sources: readonly FireSightSource[],
    factions: ReadonlySet<Identifier>,
  ): void {
    for (const factionId of factions) {
      const aliases = this.aliases.get(factionId) ?? new Map<Identifier, FireEffectAlias>();
      this.aliases.set(factionId, aliases);
      const effects: ObservedFireEffect[] = [];
      for (const source of sources) {
        const visible = visibleVolume(source, factionId, frame);
        if (!visible) continue;
        let alias = aliases.get(source.sourceId);
        if (!alias) {
          alias = { effectId: `fire-effect-${aliases.size + 1}`, firstObservedTick: frame.tick };
          aliases.set(source.sourceId, alias);
        }
        const { kind, positionMeters, radiusMeters, heightMeters, strengthFraction } = visible;
        effects.push(
          Object.freeze({
            ...alias,
            kind,
            positionMeters: Object.freeze({ ...positionMeters }),
            radiusMeters,
            heightMeters,
            strengthFraction,
            observedTick: frame.tick,
          }),
        );
      }
      this.current.set(factionId, Object.freeze(effects));
    }
  }

  observe(factionId: Identifier): readonly ObservedFireEffect[] {
    return this.current.get(factionId) ?? [];
  }
}
