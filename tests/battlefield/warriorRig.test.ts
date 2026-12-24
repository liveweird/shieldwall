import { readFile } from 'node:fs/promises';
import {
  Animation,
  AnimationGroup,
  NullEngine,
  Quaternion,
  Scene,
  TransformNode,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

describe('observed warrior rig', () => {
  it('loads the asset rigs idle and retains actual joint rotations between detail levels', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const poses = [];
      for (const detail of ['low', 'high']) {
        const bytes = await readFile(
          new URL(`../../public/assets/warrior-reed-${detail}.glb`, import.meta.url),
        );
        const container = await loadWarriorContainer(bytes, scene);
        expect(container.animationGroups.every(({ isStarted }) => !isStarted)).toBe(true);
        const instance = container.instantiateModelsToScene((name) => `${detail}-${name}`, false);
        const rig = new WarriorRig(instance.animationGroups, `${detail}-`);
        rig.apply('Fall', 0.6);
        poses.push(rig.capture());
        instance.dispose();
        container.dispose();
      }
      expect(poses[0].get('UpperLeg.L')?.toEulerAngles().x).toBeLessThan(-0.2);
      expect(poses[0]).toEqual(poses[1]);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('blends rotations by supplied progress and returns untracked joints to rest', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const shoulder = new TransformNode('reed-1-Shoulder.R', scene);
      const elbow = new TransformNode('reed-1-LowerArm.R', scene);
      const buildClip = (name: string, joint: TransformNode) => {
        const group = new AnimationGroup(`reed-1-${name}`, scene);
        const track = new Animation(
          'turn',
          'rotationQuaternion',
          30,
          Animation.ANIMATIONTYPE_QUATERNION,
        );
        track.setKeys([
          { frame: 0, value: Quaternion.Identity() },
          { frame: 30, value: Quaternion.FromEulerAngles(0, Math.PI / 2, 0) },
        ]);
        group.addTargetedAnimation(track, joint);
        return group;
      };
      const rig = new WarriorRig(
        [buildClip('Idle', shoulder), buildClip('Melee', elbow)],
        'reed-1-',
      );

      rig.apply('Melee', 1);
      const start = rig.capture();
      expect(start.get('LowerArm.R')?.toEulerAngles().y).toBeCloseTo(Math.PI / 2);
      rig.apply('Idle', 1, 0.5, start);
      expect(shoulder.rotationQuaternion?.toEulerAngles().y).toBeCloseTo(Math.PI / 4);
      expect(elbow.rotationQuaternion?.toEulerAngles().y).toBeCloseTo(Math.PI / 4);
      rig.apply('Idle', 1);
      expect(shoulder.rotationQuaternion?.toEulerAngles().y).toBeCloseTo(Math.PI / 2);
      expect(elbow.rotationQuaternion?.toEulerAngles().y).toBeCloseTo(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
