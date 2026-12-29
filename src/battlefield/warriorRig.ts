import {
  Quaternion,
  Vector3,
  TransformNode,
  LoadAssetContainerAsync,
  type Animation,
  type AnimationGroup,
  type Scene,
} from '@babylonjs/core';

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

  constructor(groups: readonly AnimationGroup[], instancePrefix: string) {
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

  apply(
    name: string,
    progress: number,
    mix = 1,
    previous?: WarriorRigSnapshot,
    seated = false,
    bowInHand = false,
    defenseYawRadians = 0,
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
      const seatedOffset = seated ? SEATED_OFFSETS.get(jointName) : undefined;
      // Lower-body joints use a stable straddling pose while the sampled clip continues
      // to drive the torso, arms, weapon and reactions.
      const rotation = seatedOffset
        ? rest.multiply(seatedOffset)
        : sample instanceof Quaternion
          ? sample
          : rest;
      const aimed =
        defenseTurn && jointName === 'Chest' ? defenseTurn.multiply(rotation) : rotation;
      const from = mix < 1 ? previous?.rotations.get(jointName) : undefined;
      const target = node.rotationQuaternion!;
      if (from) Quaternion.SlerpToRef(from, aimed, mix, target);
      else target.copyFrom(aimed);
    }
  }
}
