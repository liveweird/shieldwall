import {
  Color3,
  GetSupportedSimultaneousLights,
  Light,
  Mesh,
  MeshBuilder,
  PointLight,
  RenderTargetTexture,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { ObservedFireEffect } from '../../packages/contracts/src/index.js';

const ANIMATION_CYCLE_TICKS = 120;
const MAX_MATERIAL_LIGHTS = 4;
const SKY_AND_SUN_LIGHTS = 2;
const MINIMUM_FLAME_STRENGTH = 0.015;
const FIRE_SHADOW_MAP_SIZE = 128;
const FIRE_SHADOW_NEAR_METERS = 0.08;

export interface FireVisualTelemetry {
  effects: number;
  flames: number;
  smoke: number;
  meshes: number;
  warmLights: number;
  phase: number;
  latestObservedTick?: number;
}

interface FireShadow {
  generator: ShadowGenerator;
  source?: string;
  casterIds?: string;
}

interface FireVisual {
  root: TransformNode;
  kind: ObservedFireEffect['kind'];
  meshes: Mesh[];
  seed: number;
}

function fraction(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function compareFlames(a: ObservedFireEffect, b: ObservedFireEffect): number {
  const priority =
    b.strengthFraction - a.strengthFraction ||
    b.radiusMeters - a.radiusMeters ||
    b.heightMeters - a.heightMeters;
  if (priority || a.effectId === b.effectId) return priority;
  return a.effectId < b.effectId ? -1 : 1;
}

function effectSeed(effectId: string): number {
  let value = 2_166_136_261;
  for (let index = 0; index < effectId.length; index += 1) {
    value ^= effectId.charCodeAt(index);
    value = Math.imul(value, 16_777_619);
  }
  return (value >>> 0) / 4_294_967_295;
}

function visualMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive: Color3,
  alpha = 1,
): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = diffuse;
  value.emissiveColor = emissive;
  value.specularColor = Color3.Black();
  value.alpha = alpha;
  value.backFaceCulling = false;
  value.disableLighting = alpha < 1;
  return value;
}

/** Observation-only fire presentation. No visual is retained once its local alias disappears. */
export class FireEffects {
  private readonly visuals = new Map<string, FireVisual>();
  private readonly warmLights = new Map<string, PointLight>();
  private readonly warmShadows = new Map<PointLight, FireShadow>();
  private readonly flameOuter: StandardMaterial;
  private readonly flameCore: StandardMaterial;
  private readonly ember: StandardMaterial;
  private readonly smoke: StandardMaterial;
  private readonly warmLightBudget: number;
  private cameraRadius = 72;
  private tick = 0;
  private reducedEffects = false;
  private latestObservedTick: number | undefined;

  constructor(private readonly scene: Scene) {
    this.warmLightBudget = Math.max(
      0,
      GetSupportedSimultaneousLights(scene, MAX_MATERIAL_LIGHTS) - SKY_AND_SUN_LIGHTS,
    );
    this.flameOuter = visualMaterial(
      scene,
      'observed-flame-outer',
      new Color3(0.94, 0.24, 0.035),
      new Color3(0.78, 0.12, 0.01),
      0.88,
    );
    this.flameCore = visualMaterial(
      scene,
      'observed-flame-core',
      new Color3(1, 0.77, 0.16),
      new Color3(1, 0.48, 0.035),
      0.94,
    );
    this.ember = visualMaterial(
      scene,
      'observed-fire-ember',
      new Color3(0.3, 0.055, 0.015),
      new Color3(0.74, 0.12, 0.01),
    );
    this.smoke = visualMaterial(
      scene,
      'observed-smoke-plume',
      new Color3(0.19, 0.2, 0.19),
      new Color3(0.055, 0.06, 0.055),
      0.34,
    );
    this.smoke.disableDepthWrite = true;
  }

  update(
    effects: readonly ObservedFireEffect[],
    tick: number,
    reducedEffects = false,
    solidCasters?: readonly Mesh[],
  ): FireVisualTelemetry {
    this.tick = tick;
    this.reducedEffects = reducedEffects;
    this.latestObservedTick = effects.reduce<number | undefined>(
      (latest, effect) => Math.max(latest ?? effect.observedTick, effect.observedTick),
      undefined,
    );
    const active = new Set<string>();
    for (const effect of effects) {
      active.add(effect.effectId);
      let visual = this.visuals.get(effect.effectId);
      if (visual?.kind !== effect.kind) {
        if (visual) this.disposeVisual(visual);
        visual = this.createVisual(effect);
        this.visuals.set(effect.effectId, visual);
      }
      this.positionVisual(visual, effect);
    }
    for (const [effectId, visual] of this.visuals) {
      if (active.has(effectId)) continue;
      this.disposeVisual(visual);
      this.visuals.delete(effectId);
    }
    this.updateWarmLights(effects, solidCasters);
    this.applyDetailTier();
    return this.telemetry();
  }

  adaptToCamera(radius: number): FireVisualTelemetry {
    this.cameraRadius = radius;
    this.applyDetailTier();
    return this.telemetry();
  }

  private createVisual(effect: ObservedFireEffect): FireVisual {
    const root = new TransformNode(`observed-${effect.kind}-${effect.effectId}`, this.scene);
    const meshes: Mesh[] = [];
    const count = effect.kind === 'flame' ? 5 : 6;
    for (let index = 0; index < count; index += 1) {
      const mesh = MeshBuilder.CreateSphere(
        `observed-${effect.kind}-${effect.effectId}-${index}`,
        { diameter: 1, segments: effect.kind === 'flame' ? 8 : 10 },
        this.scene,
      );
      mesh.parent = root;
      mesh.material =
        effect.kind === 'smoke'
          ? this.smoke
          : index === 0
            ? this.ember
            : index % 2 === 0
              ? this.flameCore
              : this.flameOuter;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.receiveShadows = false;
      meshes.push(mesh);
    }
    return { root, kind: effect.kind, meshes, seed: effectSeed(effect.effectId) };
  }

  private positionVisual(visual: FireVisual, effect: ObservedFireEffect): void {
    const strength = fraction(effect.strengthFraction);
    const radius = Math.max(0.12, effect.radiusMeters);
    const height = Math.max(0.18, effect.heightMeters);
    const phase = (this.animationTick() / ANIMATION_CYCLE_TICKS) * Math.PI * 2;
    visual.root.position.copyFromFloats(
      effect.positionMeters.x,
      effect.positionMeters.y,
      effect.positionMeters.z,
    );
    for (const [index, mesh] of visual.meshes.entries()) {
      const offset = index / Math.max(1, visual.meshes.length - 1);
      const angle = visual.seed * Math.PI * 2 + index * 2.17;
      if (visual.kind === 'flame') {
        const sway = Math.sin(phase * (1 + index * 0.13) + angle) * radius * 0.12;
        const width = radius * (index === 0 ? 1.55 : 0.7 - offset * 0.22);
        const flameHeight = height * (index === 0 ? 0.18 : 0.35 + offset * 0.42);
        mesh.position.set(
          Math.cos(angle) * radius * offset * 0.3 + sway,
          index === 0 ? height * 0.07 : height * (0.18 + offset * 0.4),
          Math.sin(angle) * radius * offset * 0.28,
        );
        mesh.scaling.set(width, flameHeight * (0.78 + strength * 0.28), width * 0.72);
      } else {
        if (this.reducedEffects && index === 0) {
          mesh.position.set(0, height * 0.49, 0);
          mesh.scaling.set(radius * 1.08, height * 0.96, radius * 0.89);
          mesh.visibility = 0.4 + strength * 0.6;
          continue;
        }
        const drift = Math.sin(phase * 0.45 + angle) * radius * 0.18;
        const plumeWidth = radius * (0.5 + offset * 0.58);
        mesh.position.set(
          Math.cos(angle) * radius * offset * 0.18 + drift,
          height * (0.12 + offset * 0.72),
          Math.sin(angle) * radius * offset * 0.16,
        );
        mesh.scaling.set(plumeWidth, height * (0.18 + offset * 0.08), plumeWidth * 0.82);
        mesh.visibility = 0.4 + strength * 0.6;
      }
    }
  }

  private updateWarmLights(
    effects: readonly ObservedFireEffect[],
    solidCasters?: readonly Mesh[],
  ): void {
    const selected =
      this.reducedEffects || this.warmLightBudget === 0
        ? []
        : effects
            .filter(
              ({ kind, strengthFraction }) =>
                kind === 'flame' && strengthFraction > MINIMUM_FLAME_STRENGTH,
            )
            .sort(compareFlames)
            .slice(0, this.warmLightBudget);
    const selectedIds = new Set(selected.map(({ effectId }) => effectId));

    // Reassign departing lights before adding any new ones to the scene.
    const availableLights: PointLight[] = [];
    for (const [effectId, light] of this.warmLights) {
      if (selectedIds.has(effectId)) continue;
      this.warmLights.delete(effectId);
      availableLights.push(light);
    }

    const phase = (this.animationTick() / ANIMATION_CYCLE_TICKS) * Math.PI * 2;
    for (const effect of selected) {
      const { effectId, strengthFraction, positionMeters, radiusMeters, heightMeters } = effect;
      const visual = this.visuals.get(effectId)!;
      let light = this.warmLights.get(effectId);
      if (!light) {
        const name = `observed-fire-light-${effectId}`;
        light = availableLights.pop();
        if (light) {
          light.name = name;
          light.id = name;
        } else {
          light = new PointLight(name, Vector3.Zero(), this.scene);
          light.diffuse = new Color3(1, 0.42, 0.1);
          light.specular = new Color3(0.8, 0.2, 0.035);
          light.shadowEnabled = false;
          // PBR's physical falloff ignores range. Standard falloff keeps the spill local.
          light.falloffType = Light.FALLOFF_STANDARD;
        }
        this.warmLights.set(effectId, light);
      }
      const strength = fraction(strengthFraction);
      const flicker = 1 + Math.sin(phase * 3 + visual.seed * Math.PI * 2) * 0.06;
      // Match the source height and reach used by the fire sight estimate.
      light.position.set(positionMeters.x, positionMeters.y + heightMeters * 0.6, positionMeters.z);
      light.range = radiusMeters + 5.2 * strength;
      light.intensity = (0.35 + strength * 1.45) * flicker;
      if (solidCasters?.length && light.range > FIRE_SHADOW_NEAR_METERS)
        this.updateWarmShadow(light, effectId, solidCasters);
      else this.removeWarmShadow(light);
    }
    for (const light of availableLights) this.disposeWarmLight(light);
  }

  private updateWarmShadow(
    light: PointLight,
    effectId: string,
    solidCasters: readonly Mesh[],
  ): void {
    let shadow = this.warmShadows.get(light);
    if (!shadow) {
      light.shadowEnabled = true;
      light.shadowMinZ = FIRE_SHADOW_NEAR_METERS;
      const generator = new ShadowGenerator(FIRE_SHADOW_MAP_SIZE, light);
      generator.bias = 0.002;
      generator.normalBias = 0.01;
      generator.getShadowMap()!.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      shadow = { generator };
      this.warmShadows.set(light, shadow);
    }
    const source = `${effectId}:${light.position.x}:${light.position.y}:${light.position.z}:${light.range}`;
    const casterIds = solidCasters.map(({ uniqueId }) => uniqueId).join(',');
    const map = shadow.generator.getShadowMap()!;
    if (light.shadowMaxZ !== light.range) light.shadowMaxZ = light.range;
    if (casterIds !== shadow.casterIds) map.renderList = [...solidCasters];
    if (source !== shadow.source || casterIds !== shadow.casterIds) {
      map.resetRefreshCounter();
      shadow.source = source;
      shadow.casterIds = casterIds;
    }
  }

  private removeWarmShadow(light: PointLight): void {
    const shadow = this.warmShadows.get(light);
    if (!shadow) return;
    shadow.generator.dispose();
    this.warmShadows.delete(light);
    light.shadowEnabled = false;
  }

  private disposeWarmLight(light: PointLight): void {
    this.removeWarmShadow(light);
    light.dispose();
  }

  private applyDetailTier(): void {
    const detailCount = this.reducedEffects
      ? { flame: 2, smoke: 1 }
      : this.cameraRadius < 35
        ? { flame: 5, smoke: 6 }
        : this.cameraRadius < 80
          ? { flame: 3, smoke: 4 }
          : { flame: 2, smoke: 2 };
    for (const visual of this.visuals.values()) {
      const visible = detailCount[visual.kind];
      visual.meshes.forEach((mesh, index) => mesh.setEnabled(index < visible));
    }
  }

  private animationTick(): number {
    return this.reducedEffects ? 0 : this.tick % ANIMATION_CYCLE_TICKS;
  }

  private telemetry(): FireVisualTelemetry {
    const values = [...this.visuals.values()];
    return {
      effects: values.length,
      flames: values.filter(({ kind }) => kind === 'flame').length,
      smoke: values.filter(({ kind }) => kind === 'smoke').length,
      meshes: values.reduce(
        (count, visual) => count + visual.meshes.filter((mesh) => mesh.isEnabled()).length,
        0,
      ),
      warmLights: [...this.warmLights.values()].filter((light) => light.isEnabled()).length,
      phase: this.animationTick(),
      ...(this.latestObservedTick === undefined
        ? {}
        : { latestObservedTick: this.latestObservedTick }),
    };
  }

  private disposeVisual(visual: FireVisual): void {
    visual.root.dispose(false, false);
  }

  dispose(): void {
    for (const light of this.warmLights.values()) this.disposeWarmLight(light);
    this.warmLights.clear();
    for (const visual of this.visuals.values()) this.disposeVisual(visual);
    this.visuals.clear();
    this.flameOuter.dispose();
    this.flameCore.dispose();
    this.ember.dispose();
    this.smoke.dispose();
  }
}
