import {
  Quaternion,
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

export type WarriorRotations = ReadonlyMap<string, Quaternion>;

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
  private readonly clips: ReadonlyMap<string, Clip>;

  constructor(groups: readonly AnimationGroup[], instancePrefix: string) {
    const joints = new Map<TransformNode, Joint>();
    const clips = new Map<string, Clip>();
    for (const group of groups) {
      const tracks = new Map<TransformNode, Animation>();
      for (const { animation, target } of group.targetedAnimations) {
        if (!(target instanceof TransformNode) || animation.targetProperty !== 'rotationQuaternion')
          continue;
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

  capture(): WarriorRotations {
    return new Map(
      this.joints.map(({ name, node, rest }) => [name, (node.rotationQuaternion ?? rest).clone()]),
    );
  }

  apply(
    name: string,
    progress: number,
    mix = 1,
    previous?: WarriorRotations,
    seated = false,
  ): void {
    const clip = this.clips.get(name);
    const frame = clip ? clip.firstFrame + progress * clip.frames : 0;
    for (const { name: jointName, node, rest } of this.joints) {
      const sample: unknown = clip?.tracks.get(node)?.evaluate(frame);
      const seatedOffset = seated ? SEATED_OFFSETS.get(jointName) : undefined;
      // Lower-body joints use a stable straddling pose while the sampled clip continues
      // to drive the torso, arms, weapon and reactions.
      const rotation = seatedOffset
        ? rest.multiply(seatedOffset)
        : sample instanceof Quaternion
          ? sample
          : rest;
      const from = mix < 1 ? previous?.get(jointName) : undefined;
      const target = node.rotationQuaternion!;
      if (from) Quaternion.SlerpToRef(from, rotation, mix, target);
      else target.copyFrom(rotation);
    }
  }
}
