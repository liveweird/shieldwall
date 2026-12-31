import { readFile } from 'node:fs/promises';
import {
  Animation,
  AnimationGroup,
  NullEngine,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { SEATED_ELEVATION_METERS } from '../../packages/simulation/src/mounts.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

describe('observed warrior rig', () => {
  it('lowers only the dromedary handler’s free forearm without accumulating rotation', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      for (const [art, lowersLead] of [
        ['green-axe-dromedary', true],
        ['red-axe-dromedary', true],
        ['green-axe-handler', false],
      ] as const) {
        const elbow = new TransformNode('handler-LowerArm.L', scene);
        const hand = new TransformNode('handler-Hand.L', scene);
        hand.parent = elbow;
        hand.position.set(0.06, 0, 0.32);
        elbow.rotationQuaternion = Quaternion.Identity();
        const track = new Animation(
          'elbow',
          'rotationQuaternion',
          30,
          Animation.ANIMATIONTYPE_QUATERNION,
        );
        track.setKeys([
          { frame: 0, value: Quaternion.Identity() },
          { frame: 30, value: Quaternion.Identity() },
        ]);
        // The fitted locomotion clips use the bind pose for the lead arm.
        const group = new AnimationGroup('handler-Melee', scene);
        group.addTargetedAnimation(track, elbow);
        const rig = new WarriorRig([group], 'handler-', art);
        const handHeight = () => hand.computeWorldMatrix(true).getTranslation().y;
        const update = (released: boolean) =>
          rig.apply('Idle', 0, 1, undefined, false, false, 0, false, false, released);
        update(false);
        const gripping = handHeight();
        update(true);
        const released = handHeight();
        if (lowersLead) expect(gripping - released).toBeGreaterThan(0.2);
        else expect(released).toBeCloseTo(gripping);
        update(true);
        expect(handHeight()).toBeCloseTo(released);
        update(false);
        expect(handHeight()).toBeCloseTo(gripping);
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('plants both riding boots on the stirrup treads through the mounted clips', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const cases = [
      ['stock', 'warrior-reed-high', [-0.037, -0.079, 0.133], [0.037, -0.079, 0.133]],
      ['green-pike', 'green-pike', [-0.077, -0.11, 0.177], [0.054, -0.116, 0.163]],
      ['green-pike', 'green-pike-low', [-0.077, -0.11, 0.177], [0.054, -0.116, 0.163]],
      ['red-pike', 'red-pike', [-0.049, -0.12, 0.185], [-0.011, -0.121, 0.169]],
      ['red-pike', 'red-pike-low', [-0.049, -0.12, 0.185], [-0.011, -0.121, 0.169]],
    ] as const;
    try {
      for (const [art, asset, left, right] of cases) {
        const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => `riding-${name}`, false);
        try {
          const rig = new WarriorRig(instance.animationGroups, 'riding-', art);
          for (const [clip, progress] of [
            ['Guard', 0],
            ['GuardMarch', 0.65],
            ['Thrust', 0.4],
          ] as const) {
            rig.apply(clip, progress, 1, undefined, true);
            const driver = rig.capture();
            rig.apply(clip, progress, 1, undefined, true, false, 0, true);
            const rider = rig.capture();
            for (const name of ['Hips', 'Chest', 'Hand.L', 'Hand.R'])
              expect(rider.rotations.get(name), `${asset} ${clip} ${name}`).toEqual(
                driver.rotations.get(name),
              );
            for (const [side, landmark] of [
              ['L', left],
              ['R', right],
            ] as const) {
              const foot = scene.getTransformNodeByName(`riding-Foot.${side}`)!;
              const tread = Vector3.TransformCoordinates(
                new Vector3(...landmark),
                foot.computeWorldMatrix(true),
              );
              const target = new Vector3(
                side === 'L' ? -0.34 : 0.34,
                0.665 - SEATED_ELEVATION_METERS,
                0.145,
              );
              expect(Vector3.Distance(tread, target), `${asset} ${clip} ${side} boot`).toBeLessThan(
                0.004,
              );
            }
          }
        } finally {
          instance.dispose();
          container.dispose();
        }
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(['mounted-green-pike', 'mounted-red-pike'])(
    '%s holds a sculpted seated pose while its thrust rotates the chest and hands',
    (art) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      try {
        const joints = [
          'Hips',
          'UpperLeg.L',
          'LowerLeg.L',
          'Foot.L',
          'UpperLeg.R',
          'LowerLeg.R',
          'Foot.R',
          'Chest',
          'Hand.L',
          'Hand.R',
        ].map((name) => new TransformNode(`rider-${name}`, scene));
        const group = new AnimationGroup('rider-Thrust', scene);
        const rest = Quaternion.FromEulerAngles(-0.15, 0.05, 0.08);
        const thrust = Quaternion.FromEulerAngles(0.45, 0.25, 0.09);
        for (const joint of joints) {
          joint.rotationQuaternion = rest.clone();
          const track = new Animation(
            'thrust',
            'rotationQuaternion',
            30,
            Animation.ANIMATIONTYPE_QUATERNION,
          );
          track.setKeys([
            { frame: 0, value: rest },
            { frame: 30, value: thrust },
          ]);
          group.addTargetedAnimation(track, joint);
        }

        const rig = new WarriorRig([group], 'rider-', art);
        rig.apply('Thrust', 1, 1, undefined, true, false, 0, true);
        for (const joint of joints.slice(0, -3))
          expect(joint.rotationQuaternion?.equalsWithEpsilon(rest), joint.name).toBe(true);
        for (const joint of joints.slice(-3))
          expect(joint.rotationQuaternion?.equalsWithEpsilon(thrust), joint.name).toBe(true);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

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
      expect(poses[0].rotations.get('UpperLeg.L')?.toEulerAngles().x).toBeLessThan(-0.2);
      expect(poses[0]).toEqual(poses[1]);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('carries and draws the bow with natural hand and string positions at both detail levels', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      for (const detail of ['low', 'high']) {
        const bytes = await readFile(
          new URL(`../../public/assets/warrior-reed-${detail}.glb`, import.meta.url),
        );
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => `${detail}-${name}`, false);
        try {
          const rig = new WarriorRig(instance.animationGroups, `${detail}-`);
          const position = (name: string) => {
            const node = scene.getTransformNodeByName(`${detail}-${name}`);
            expect(node, `${detail} rig needs ${name}`).not.toBeNull();
            return node!.computeWorldMatrix(true).getTranslation();
          };
          const legJoints = [
            'UpperLeg.L',
            'UpperLeg.R',
            'LowerLeg.L',
            'LowerLeg.R',
            'Foot.L',
            'Foot.R',
          ];
          let carriedNock: Vector3 | undefined;
          for (const [clip, progress] of [
            ['Idle', 0.3],
            ['March', 0.3],
          ] as const) {
            rig.apply(clip, progress);
            const regularLegs = rig.capture();
            rig.apply(clip, progress, 1, undefined, false, true);
            const bowLegs = rig.capture();
            for (const joint of legJoints) {
              expect(bowLegs.rotations.get(joint), `${detail} ${clip} ${joint}`).toEqual(
                regularLegs.rotations.get(joint),
              );
            }
            expect(position('Hand.L').y, `${detail} ${clip} left hand`).toBeGreaterThan(0.9);
            expect(position('Hand.L').y, `${detail} ${clip} left hand`).toBeLessThan(1.2);
            expect(position('Hand.R').y, `${detail} ${clip} right hand`).toBeLessThan(1.1);
            if (clip === 'Idle') carriedNock = position('BowNock');
          }

          rig.apply('March', 0, 1, undefined, false, true);
          const back = position('Hand.R').z;
          rig.apply('March', 0.5, 1, undefined, false, true);
          expect(position('Hand.R').z - back).toBeGreaterThan(0.08);

          rig.apply('Bow', 0.55, 1, undefined, false, true);
          expect(position('Hand.L').y, `${detail} drawn left hand`).toBeGreaterThan(1.35);
          expect(position('Hand.L').z, `${detail} drawn left hand forward`).toBeGreaterThan(0.65);
          expect(position('Hand.R').y, `${detail} drawn right hand`).toBeGreaterThan(1.45);
          expect(
            position('BowNock').subtract(position('Hand.R')).length(),
            `${detail} string nock at drawing hand`,
          ).toBeLessThan(0.1);

          const drawn = rig.capture();
          rig.apply('Hit', 0, 0.5, drawn);
          const halfway = rig.capture().nock!;
          rig.apply('Hit', 0);
          expect(halfway.x).toBeCloseTo((drawn.nock!.x + rig.capture().nock!.x) / 2);
          rig.apply('Bow', 1, 1, undefined, false, true);
          expect(position('Hand.L').y, `${detail} released left hand`).toBeGreaterThan(0.9);
          expect(position('Hand.L').y, `${detail} released left hand`).toBeLessThan(1.2);
          expect(position('Hand.R').y, `${detail} released right hand`).toBeLessThan(1.1);
          expect(
            position('BowNock').subtract(carriedNock!).length(),
            `${detail} string returns to carried position`,
          ).toBeLessThan(0.15);
          expect(
            position('BowNock').subtract(position('Hand.R')).length(),
            `${detail} released string clears drawing hand`,
          ).toBeGreaterThan(0.1);
        } finally {
          instance.dispose();
          container.dispose();
        }
      }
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
      expect(start.rotations.get('LowerArm.R')?.toEulerAngles().y).toBeCloseTo(Math.PI / 2);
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
