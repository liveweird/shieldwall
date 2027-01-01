import {
  Color3,
  Mesh,
  Quaternion,
  Ray,
  StandardMaterial,
  Vector3,
  VertexData,
  type AbstractMesh,
  type Scene,
  type Skeleton,
} from '@babylonjs/core';
import type {
  CharacterCondition,
  LivingEntity,
  WoundRegion,
} from '../../packages/contracts/src/index.js';
import { woundBleedingRate } from '../../packages/simulation/src/combatDamage.js';

// Small garment-surface offsets in the common rig's joint space, in metres.
const ANCHORS = {
  head: { joint: 'Head', at: [0.048, 0.034, 0.103], angle: 0.32, width: 0.045, height: 0.065 },
  torso: { joint: 'Chest', at: [0.047, -0.105, 0.174], angle: 0.16, width: 0.072, height: 0.114 },
  'left-arm': {
    joint: 'UpperArm.L',
    at: [-0.052, -0.117, 0.071],
    angle: -0.37,
    width: 0.057,
    height: 0.112,
  },
  'right-arm': {
    joint: 'UpperArm.R',
    at: [0.052, -0.117, 0.071],
    angle: 0.37,
    width: 0.057,
    height: 0.112,
  },
  'left-leg': {
    joint: 'UpperLeg.L',
    at: [-0.021, -0.125, 0.1],
    angle: -0.19,
    width: 0.058,
    height: 0.117,
  },
  'right-leg': {
    joint: 'UpperLeg.R',
    at: [0.021, -0.125, 0.1],
    angle: 0.19,
    width: 0.058,
    height: 0.117,
  },
} as const;
const REGIONS = Object.keys(ANCHORS) as WoundRegion[];
const MAX_CUT_RATE = woundBleedingRate({ kind: 'cut', severity: 1 });

export interface FigureWoundMarks {
  update(condition: CharacterCondition | undefined, meleeState: LivingEntity['meleeState']): void;
  dispose(): void;
}

export interface WoundMarkSource {
  readonly skeleton: Skeleton;
  readonly body: readonly AbstractMesh[];
}

interface SurfaceAnchor {
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

function jointNode(skeleton: Skeleton, joint: string) {
  return skeleton.bones
    .find(({ name }) => name === joint || name.endsWith(`-${joint}`))
    ?.getTransformNode();
}

function fitSurface(source: WoundMarkSource, region: WoundRegion): SurfaceAnchor | null {
  const {
    joint,
    at: [x, y],
  } = ANCHORS[region];
  const node = jointNode(source.skeleton, joint);
  if (!node) return null;
  const world = node.computeWorldMatrix(true);
  const inverse = world.clone().invert();
  const forward = Vector3.TransformNormal(new Vector3(0, 0, 1), world).normalize();
  const body = [...source.body];
  for (const [dx, dy] of [
    [0, 0],
    [-x * 0.6, 0],
    [0, -0.035],
    [0, 0.035],
  ]) {
    const origin = Vector3.TransformCoordinates(new Vector3(x + dx, y + dy, 0.235), world);
    const ray = new Ray(origin, forward.negate(), 0.255);
    const hit = ray.intersectsMeshes(body).find(({ pickedPoint }) => pickedPoint);
    if (!hit?.pickedPoint) continue;
    const normal = hit.getNormal(true) ?? forward;
    if (Vector3.Dot(normal, forward) < 0) normal.negateInPlace();
    const localNormal = Vector3.TransformNormal(normal, inverse).normalize();
    const localPoint = Vector3.TransformCoordinates(hit.pickedPoint, inverse);
    return {
      position: localPoint.add(localNormal.scale(0.004)),
      rotation: Quaternion.RotationYawPitchRoll(
        Math.atan2(localNormal.x, localNormal.z),
        -Math.asin(Math.max(-1, Math.min(1, localNormal.y))),
        0,
      ),
    };
  }
  return null;
}

function markMaterial(scene: Scene, name: string, tint: Color3): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = tint;
  material.emissiveColor = tint.scale(0.13);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  return material;
}

function makeStencil(scene: Scene): Mesh {
  const stencil = new Mesh('wound-mark-stencil', scene);
  const geometry = new VertexData();
  geometry.positions = [
    -0.42, 0.35, 0, -0.19, 0.47, 0, 0.42, 0.34, 0, 0.3, 0.15, 0, 0.09, -0.08, 0, 0.01, -0.49, 0,
    -0.09, -0.4, 0, -0.17, -0.08, 0,
  ];
  geometry.indices = [0, 1, 7, 1, 2, 3, 1, 3, 7, 3, 4, 7, 4, 5, 6, 4, 6, 7];
  geometry.normals = geometry.positions.map((_, index) => (index % 3 === 2 ? 1 : 0));
  geometry.applyToMesh(stencil);
  stencil.isPickable = false;
  stencil.setEnabled(false);
  return stencil;
}

/** Scene-owned geometry and materials. Each binding follows one friendly skin instance. */
export class WoundVisuals {
  private readonly stencil: Mesh;
  private readonly fresh: StandardMaterial;
  private readonly dry: StandardMaterial;
  private readonly bindings = new Set<FigureWoundMarks>();
  private readonly surfaces = new WeakMap<
    Skeleton,
    Partial<Record<WoundRegion, SurfaceAnchor | null>>
  >();

  constructor(scene: Scene) {
    this.stencil = makeStencil(scene);
    this.fresh = markMaterial(scene, 'wound-mark-fresh', new Color3(0.39, 0.047, 0.035));
    this.dry = markMaterial(scene, 'wound-mark-dry', new Color3(0.16, 0.038, 0.027));
  }

  bind(figureId: string, skeleton: Skeleton, source?: WoundMarkSource): FigureWoundMarks {
    const marks = new Map<WoundRegion, Mesh>();
    const binding: FigureWoundMarks = {
      update: (condition, meleeState) => {
        if (!this.bindings.has(binding)) return;
        if (!condition?.wounds.length) {
          for (const mark of marks.values()) mark.setEnabled(false);
          return;
        }
        const rates: Partial<Record<WoundRegion, number>> = {};
        for (const wound of condition.wounds) {
          const rate = woundBleedingRate(wound);
          if (rate > 0) rates[wound.region] = (rates[wound.region] ?? 0) + rate;
        }
        const bleeding =
          !!meleeState && meleeState.phase !== 'incapacitated' && !condition.incapacitated;
        for (const region of REGIONS) {
          const rate = rates[region];
          if (!rate) {
            marks.get(region)?.setEnabled(false);
            continue;
          }
          const anchor = ANCHORS[region];
          let mark = marks.get(region);
          if (!mark) {
            const joint = jointNode(skeleton, anchor.joint);
            if (!joint) continue;
            const surface = source ? this.surfaceFor(source, region) : undefined;
            if (source && !surface) continue;
            mark = this.stencil.clone(`wound-mark-${figureId}-${region}`, joint, true);
            if (surface) {
              mark.position.copyFrom(surface.position);
              mark.rotationQuaternion = surface.rotation.clone();
            } else {
              const [x, y, z] = anchor.at;
              mark.position.set(x, y, z);
              mark.rotation.y = anchor.angle;
            }
            marks.set(region, mark);
          }
          const strength = Math.min(1, rate / MAX_CUT_RATE);
          const scale = 0.66 + 0.34 * strength;
          mark.scaling.set(anchor.width * scale, anchor.height * scale, 1);
          mark.material = bleeding ? this.fresh : this.dry;
          mark.visibility = (0.25 + 0.65 * strength) * (bleeding ? 1 : 0.72);
          mark.setEnabled(true);
        }
      },
      dispose: () => {
        for (const mark of marks.values()) mark.dispose();
        marks.clear();
        this.bindings.delete(binding);
      },
    };
    this.bindings.add(binding);
    return binding;
  }

  dispose(): void {
    for (const binding of this.bindings) binding.dispose();
    this.stencil.dispose();
    this.fresh.dispose();
    this.dry.dispose();
  }

  private surfaceFor(source: WoundMarkSource, region: WoundRegion): SurfaceAnchor | null {
    let surfaces = this.surfaces.get(source.skeleton);
    if (!surfaces) {
      surfaces = {};
      this.surfaces.set(source.skeleton, surfaces);
    }
    if (surfaces[region] === undefined) surfaces[region] = fitSurface(source, region);
    return surfaces[region];
  }
}
