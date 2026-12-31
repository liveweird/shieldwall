import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: {
      numErrors: number;
      numWarnings: number;
      messages: { severity: number; message: string }[];
    };
    info: { totalTriangleCount: number };
  }>;
};

const length = (p: ArrayLike<number>, a: number, b: number) =>
  Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]);

describe.each([
  {
    asset: 'red-axe-dromedary',
    faction: 'hill',
    sourceSha256: 'b6eb0d88b9f33cb63235cfd96e98fb1a59b772293208d61967b4ec4c997282c6',
    axis: [171, -105, 114].map((v) => v / Math.hypot(171, 105, 114)),
  },
  {
    asset: 'green-axe-dromedary',
    faction: 'reed',
    sourceSha256: '01ffe97e3c1bb3d3e9d481ceb837b55f5465206e0f7633be8cc6c449fae6e699',
    axis: [81, -61, 98].map((v) => v / Math.hypot(81, 61, 98)),
  },
  {
    asset: 'green-axe-handler',
    faction: 'reed',
    sourceSha256: '3971683dad89a664468a3b43ae0b98ed75be3da286f564ddbd6882ec20c1aa97',
    axis: [0.706, -0.571, 0.417],
  },
  {
    asset: 'red-axe-handler',
    faction: 'hill',
    sourceSha256: 'a0a467ab3233d1c9a8a3be282dd9577d15f14e097500d3a8e5a0c672da2fffe0',
    axis: [163, -118, 128].map((v) => v / Math.hypot(163, 118, 128)),
  },
])('$asset', ({ asset, faction, sourceSha256, axis }) => {
  it.each(['high', 'low'])(
    'fits the %s detail model to the warrior rig without fused equipment',
    async (quality) => {
      const file = asset + (quality === 'high' ? '.glb' : '-low.glb');
      const bytes = await readFile(new URL('../../public/assets/' + file, import.meta.url));
      const { issues, info } = await validateBytes(bytes);
      expect(
        issues.numErrors + issues.numWarnings,
        JSON.stringify(issues.messages.filter((item) => item.severity <= 1).slice(0, 4)),
      ).toBe(0);
      expect(info.totalTriangleCount).toBeLessThan(quality === 'high' ? 50000 : 3500);
      const model = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(model.extras.shieldwall).toMatchObject({
        sourceSha256,
        culture: 'norse',
        faction,
        role: 'axe-handler',
        quality,
      });
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      try {
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => 'test-' + name, false);
        const rig = new WarriorRig(instance.animationGroups, 'test-');
        const body = scene.getMeshByName('test-Body') as Mesh;
        const axe = scene.getMeshByName('test-Axe') as Mesh;
        expect(scene.getMeshByName('test-Shield')).toBeTruthy();
        expect(body.skeleton!.bones).toHaveLength(21);
        const rest = body.getVerticesData('position')!;
        const triangles = body.getIndices()!;
        const shaft = axe.getVerticesData('position')!;
        const along = [];
        for (let i = 0; i < shaft.length; i += 3)
          along.push(shaft[i] * axis[0] + shaft[i + 1] * axis[1] + shaft[i + 2] * axis[2]);
        expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(0.75, 1);
        for (const [clip, progress] of [
          ['Idle', 0],
          ['March', 0.25],
          ['Guard', 0],
          ['Melee', 0.32],
          ['Melee', 0.65],
          ['Fall', 1],
        ] as const) {
          rig.apply(clip, progress);
          body.skeleton!.prepare(true);
          const p = body.getPositionData(true)!;
          if (clip === 'Idle') {
            let height = 0,
              left = Infinity,
              right = Infinity;
            for (let i = 0; i < p.length; i += 3) {
              height = Math.max(height, p[i + 1]);
              if (p[i] < 0) right = Math.min(right, p[i + 1]);
              else left = Math.min(left, p[i + 1]);
            }
            expect(height).toBeCloseTo(1.94, 1);
            for (const sole of [left, right]) expect(Math.abs(sole)).toBeLessThan(0.015);
          }
          // A single triangle bridging the fist and coat stretches as the arm swings.
          let stretch = 0;
          for (let i = 0; i < triangles.length; i++) {
            const a = 3 * triangles[i],
              b = 3 * triangles[i % 3 === 2 ? i - 2 : i + 1];
            stretch = Math.max(stretch, length(p, a, b) - length(rest, a, b));
          }
          expect(stretch, clip + ' ' + progress).toBeLessThan(quality === 'high' ? 0.1 : 0.22);
        }
        instance.dispose();
        container.dispose();
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
});
