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

// Fitted against each pike sculpt's asymmetric ankle and wrist bind positions.
// The cart and carriage have matching footboard positions relative to the seat.
const FALLBACK_DRIVER_ANGLES = {
  'green-pike': {
    'UpperLeg.L': [-1.2745, 1.3855, -1.3424],
    'LowerLeg.L': [1.363, 1.4683, 2.0132],
    'Foot.L': [-0.1608, -0.2048, -0.2444],
    'UpperArm.L': [-0.6917, 0.3845, 0.1142],
    'LowerArm.L': [-0.4129, -0.4512, -0.1896],
    'Hand.L': [0.8846, -2.7815, 3.1107],
    'UpperLeg.R': [-1.2749, -1.7439, 1.7134],
    'LowerLeg.R': [1.2147, -0.4745, -0.8843],
    'Foot.R': [0.2582, 0.3239, 0.1595],
    'UpperArm.R': [-0.479, -0.3227, -0.2008],
    'LowerArm.R': [0.4151, 0.3, 0.122],
    'Hand.R': [1.1916, 0.6317, 0.6842],
  },
  'red-pike': {
    'UpperLeg.L': [-1.2263, 1.6354, -1.5797],
    'LowerLeg.L': [1.3872, 2.2871, 2.8294],
    'Foot.L': [-0.1822, -0.1137, -0.1828],
    'UpperArm.L': [-0.9271, 0.5186, -0.037],
    'LowerArm.L': [-0.0495, -0.3642, -0.6203],
    'Hand.L': [0.9461, 2.8353, 2.5447],
    'UpperLeg.R': [-1.31, -1.8501, 1.8745],
    'LowerLeg.R': [1.4886, -0.5545, -0.912],
    'Foot.R': [0.1286, 0.0587, 0.1085],
    'UpperArm.R': [-0.471, -0.3188, -0.1785],
    'LowerArm.R': [0.5731, 0.3087, 0.1542],
    'Hand.R': [1.0739, 0.3747, 0.4033],
  },
} as const;
const FALLBACK_DRIVER_OFFSETS = new Map(
  Object.entries(FALLBACK_DRIVER_ANGLES).map(([art, joints]) => [
    art,
    new Map(
      Object.entries(joints).map(([joint, [x, y, z]]) => [
        joint,
        Quaternion.FromEulerAngles(x, y, z),
      ]),
    ),
  ]),
);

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
    // The pike hand joint seats the pole. Move the rein end slightly inward
    // to the curled fingers.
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
    // The dedicated driver starts seated. The fallback pike bodies need
    // adjusted limbs to reach the footboard and reins from their standing bind poses.
    const driverOffsets =
      drivingCart && this.art !== 'cart-driver'
        ? (FALLBACK_DRIVER_OFFSETS.get(this.art) ?? CART_DRIVER_OFFSETS)
        : undefined;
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
      const driverOffset = driverOffsets?.get(jointName);
      const releasedElbow =
        loweredLeadArm && jointName === 'LowerArm.L' ? rest.multiply(loweredLeadArm) : undefined;
      // Lower-body joints use a stable straddling pose while the sampled clip continues
      // to drive the torso, arms, weapon and reactions.
      const rotation = driverOffsets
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
