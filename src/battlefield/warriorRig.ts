import {
  Quaternion,
  Vector3,
  TransformNode,
  LoadAssetContainerAsync,
  type Animation,
  type AnimationGroup,
  type Scene,
} from '@babylonjs/core';
import { CART_DRIVER_OFFSETS } from './cartDriver.js';
import { isDromedaryHandlerArt } from './dromedaryHandlerArt.js';

interface Joint {
  readonly name: string;
  readonly node: TransformNode;
  readonly rest: Quaternion;
}

interface Clip {
  readonly firstFrame: number;
  readonly frames: number;
  readonly tracks: ReadonlyMap<TransformNode, Animation>;
}

export interface WarriorRigSnapshot {
  rotations: ReadonlyMap<string, Quaternion>;
  nock?: Vector3;
}

const SEATED_OFFSETS = new Map<string, Quaternion>([
  ['Hips', Quaternion.FromEulerAngles(-0.08, 0, 0)],
  ['UpperLeg.L', Quaternion.FromEulerAngles(-1.02, 0, -0.38)],
  ['UpperLeg.R', Quaternion.FromEulerAngles(-1.02, 0, 0.38)],
  ['LowerLeg.L', Quaternion.FromEulerAngles(1.34, 0, 0.08)],
  ['LowerLeg.R', Quaternion.FromEulerAngles(1.34, 0, -0.08)],
  ['Foot.L', Quaternion.FromEulerAngles(-0.3, 0, 0)],
  ['Foot.R', Quaternion.FromEulerAngles(-0.3, 0, 0)],
]);

// Angles in radians for the thigh, shin and boot, fitted to the stirrup
// treads at ±0.34 X, 0.665 Y and 0.145 Z in the horse's frame. The imported
// boots start at asymmetric positions and angles in their bind poses.
const RIDING_LEG_ANGLES = {
  stock: [
    [-0.715, -0.309, -0.342],
    [1.483, 0, 0],
    [-0.662, 0.711, -0.236],
    [-0.715, 0.309, 0.342],
    [1.483, 0, 0],
    [-0.662, -0.711, 0.236],
  ],
  'green-pike': [
    [-0.323, -0.411, -0.145],
    [1.279, -0.701, -0.549],
    [-0.69, 1.104, -0.661],
    [-0.649, 0.365, 0.128],
    [1.337, 0.777, 0.738],
    [-0.602, -0.775, 0.323],
  ],
  'red-pike': [
    [-0.464, -0.468, -0.229],
    [1.426, -0.213, 0.053],
    [-0.611, 0.946, -0.654],
    [-0.679, 0.332, 0.325],
    [1.441, 0.043, -0.172],
    [-0.539, -0.733, 0.382],
  ],
  'green-axe': [
    [-0.63, -0.427, -0.025],
    [1.383, -1.389, -1.309],
    [-0.62, 0.945, -0.583],
    [-0.643, 0.376, 0.098],
    [1.374, 1.396, 1.297],
    [-0.682, -0.827, 0.456],
  ],
  'green-bow': [
    [-0.839, -0.273, -0.235],
    [1.409, -1.392, -1.216],
    [-0.341, 1.125, -0.483],
    [-0.708, 0.232, 0.285],
    [1.363, 1.192, 0.948],
    [-0.548, -0.774, 0.332],
  ],
} as const;
const RIDING_LEG_JOINTS = [
  'UpperLeg.L',
  'LowerLeg.L',
  'Foot.L',
  'UpperLeg.R',
  'LowerLeg.R',
  'Foot.R',
] as const;
const RIDING_OFFSETS = new Map(
  Object.entries(RIDING_LEG_ANGLES).map(([art, angles]) => [
    art,
    new Map([
      ['Hips', SEATED_OFFSETS.get('Hips')!],
      ...angles.map(
        ([x, y, z], i) => [RIDING_LEG_JOINTS[i], Quaternion.FromEulerAngles(x, y, z)] as const,
      ),
    ]),
  ]),
);
// The dedicated rider meshes already sit in the saddle in their bind poses.
const SADDLE_BIND_OFFSETS = new Map(
  ['Hips', ...RIDING_LEG_JOINTS].map((name) => [name, Quaternion.Identity()]),
);
RIDING_OFFSETS.set('mounted-green-pike', SADDLE_BIND_OFFSETS);
RIDING_OFFSETS.set('mounted-red-pike', SADDLE_BIND_OFFSETS);

export async function loadWarriorContainer(source: string | Uint8Array, scene: Scene) {
  const { GLTFLoaderAnimationStartMode } = await import('@babylonjs/loaders/glTF');
  return LoadAssetContainerAsync(source, scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } },
  });
}

/** Samples the common glTF rig in battle time, with its rest pose for unauthored joints. */
export class WarriorRig {
  private readonly joints: readonly Joint[];
  private readonly string?: { node: TransformNode; rest: Vector3; track: Animation };
  private readonly clips: ReadonlyMap<string, Clip>;

  constructor(
    groups: readonly AnimationGroup[],
    instancePrefix: string,
    private readonly art = 'stock',
  ) {
    const joints = new Map<TransformNode, Joint>();
    const clips = new Map<string, Clip>();
    for (const group of groups) {
      const tracks = new Map<TransformNode, Animation>();
      for (const { animation, target } of group.targetedAnimations) {
        if (!(target instanceof TransformNode)) continue;
        if (target.name === instancePrefix + 'BowNock' && animation.targetProperty === 'position') {
          this.string = { node: target, rest: target.position.clone(), track: animation };
          continue;
        }
        if (animation.targetProperty !== 'rotationQuaternion') continue;
        target.rotationQuaternion ??= Quaternion.FromEulerVector(target.rotation);
        if (!joints.has(target)) {
          joints.set(target, {
            name: target.name.slice(instancePrefix.length),
            node: target,
            rest: target.rotationQuaternion.clone(),
          });
        }
        tracks.set(target, animation);
      }
      clips.set(group.name.slice(instancePrefix.length), {
        firstFrame: group.from,
        frames: group.to - group.from,
        tracks,
      });
    }
    this.joints = [...joints.values()];
    this.clips = clips;
  }

  capture(): WarriorRigSnapshot {
    return {
      rotations: new Map(
        this.joints.map(({ name, node, rest }) => [
          name,
          (node.rotationQuaternion ?? rest).clone(),
        ]),
      ),
      ...(this.string ? { nock: this.string.node.position.clone() } : {}),
    };
  }

  cartReinGrip(side: 'L' | 'R'): Vector3 | undefined {
    const hand = this.joints.find(({ name }) => name === `Hand.${side}`)?.node;
    if (!hand) return undefined;
    if (this.art === 'cart-driver') return hand.computeWorldMatrix(true).getTranslation();
    // The stock hand joint is at the grip after the sculpt's arm-length
    // correction. End just inside the curled fingers on the horse side.
    return Vector3.TransformCoordinates(new Vector3(0, 0.025, 0), hand.computeWorldMatrix(true));
  }

  apply(
    name: string,
    progress: number,
    mix = 1,
    previous?: WarriorRigSnapshot,
    seated = false,
    bowInHand = false,
    defenseYawRadians = 0,
    ridingHorse = false,
    drivingCart = false,
    releasedDromedaryLead = false,
  ): void {
    const clip = this.clips.get(name);
    const frame = clip ? clip.firstFrame + progress * clip.frames : 0;
    const defenseTurn = defenseYawRadians
      ? Quaternion.FromEulerAngles(0, defenseYawRadians, 0)
      : undefined;
    // Carry is the first frame of the draw. Keep the walking stride and the
    // small chest and head movement of the underlying locomotion clip.
    const carry =
      bowInHand && (name === 'Idle' || name === 'March') ? this.clips.get('Bow') : undefined;
    // The fitted driver clip starts at the seated bind pose. Only the
    // stock fallback needs the standing rig's rotated limbs.
    const stockDriver = drivingCart && this.art !== 'cart-driver';
    const loweredLeadArm =
      releasedDromedaryLead &&
      isDromedaryHandlerArt(this.art) &&
      (name === 'Idle' || name === 'March')
        ? Quaternion.RotationAxis(Vector3.Right(), 0.95)
        : undefined;
    const seatedOffsets =
      seated && !drivingCart
        ? ridingHorse
          ? (RIDING_OFFSETS.get(this.art) ?? RIDING_OFFSETS.get('stock'))
          : SEATED_OFFSETS
        : undefined;
    if (this.string) {
      const point: unknown = name === 'Bow' ? this.string.track.evaluate(frame) : undefined;
      const target = point instanceof Vector3 ? point : this.string.rest;
      if (mix < 1 && previous?.nock)
        Vector3.LerpToRef(previous.nock, target, mix, this.string.node.position);
      else this.string.node.position.copyFrom(target);
    }
    for (const { name: jointName, node, rest } of this.joints) {
      const base: unknown = clip?.tracks.get(node)?.evaluate(frame);
      const held: unknown =
        carry && !jointName.includes('Leg.') && !jointName.startsWith('Foot.')
          ? carry.tracks.get(node)?.evaluate(carry.firstFrame)
          : undefined;
      let sample = base;
      if (held instanceof Quaternion) {
        sample = held;
        if (base instanceof Quaternion) {
          if (jointName === 'Chest' || jointName === 'Head') sample = held.multiply(base);
          // Let the free arm swing with the opposite leg, keeping the bow steady.
          if (jointName === 'UpperArm.R' && name === 'March')
            sample = Quaternion.Slerp(rest, base, 0.4).multiply(held);
        }
      }
      const seatedOffset = seatedOffsets?.get(jointName);
      const driverOffset = stockDriver ? CART_DRIVER_OFFSETS.get(jointName) : undefined;
      const releasedElbow =
        loweredLeadArm && jointName === 'LowerArm.L' ? rest.multiply(loweredLeadArm) : undefined;
      // Lower-body joints use a stable straddling pose while the sampled clip continues
      // to drive the torso, arms, weapon and reactions.
      const rotation = stockDriver
        ? driverOffset
          ? rest.multiply(driverOffset)
          : rest
        : seatedOffset
          ? rest.multiply(seatedOffset)
          : (releasedElbow ?? (sample instanceof Quaternion ? sample : rest));
      const aimed =
        !drivingCart && defenseTurn && jointName === 'Chest'
          ? defenseTurn.multiply(rotation)
          : rotation;
      const from = mix < 1 ? previous?.rotations.get(jointName) : undefined;
      const target = node.rotationQuaternion!;
      if (from) Quaternion.SlerpToRef(from, aimed, mix, target);
      else target.copyFrom(aimed);
    }
  }
}
