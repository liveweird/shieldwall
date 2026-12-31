import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene, VertexBuffer } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: { numErrors: number; numWarnings: number; messages: unknown[] };
  }>;
};

it('keeps both fitted dromedary silhouettes in metres, with four grounded, independent feet', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const { clearanceRadiusMeters, withersHeightMeters } = animalProfile('dromedary-v1').body;
  try {
    let sourceHash = '';
    for (const low of [false, true]) {
      const file = low ? 'bare-dromedary-low.glb' : 'bare-dromedary.glb';
      const bytes = await readFile(new URL('../../public/assets/' + file, import.meta.url));
      const { issues } = await validateBytes(new Uint8Array(bytes));
      expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.extras.shieldwall).toMatchObject({
        quality: low ? 'low' : 'high',
        role: 'dromedary',
        sourceSha256: 'fa3a2d1de214573686a5118f3e9e5cd17cd660709b3d62bd976f155c312083bd',
      });
      if (low) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(sourceHash);
      else sourceHash = createHash('sha256').update(bytes).digest('hex');
      expect(gltf.images?.length ?? 0).toBe(low ? 0 : 3);
      const container = await loadWarriorContainer(new Uint8Array(bytes), scene);
      try {
        const mesh = container.meshes.find((m) => m.name === 'DromedaryBody');
        if (!(mesh instanceof Mesh) || !mesh.skeleton)
          throw Error('Missing skinned dromedary body');
        expect(mesh.skeleton.name).toBe('DromedaryRig');
        expect(mesh.skeleton.bones).toHaveLength(20);
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(low ? 4500 : 45000);
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;

        const extent = new Map<string, number[]>();
        let radius = 0,
          withers = 0,
          ear = 0,
          hump = 0,
          muzzleMin = Infinity,
          muzzleMax = -Infinity,
          lowest = Infinity;
        for (let i = 0; i < mesh.getTotalVertices(); i++) {
          const x = positions[i * 3],
            y = positions[i * 3 + 1],
            z = positions[i * 3 + 2];
          lowest = Math.min(lowest, y);
          ear = Math.max(ear, y);
          radius = Math.max(radius, Math.hypot(x, z));
          // Sample across the shoulder at the foreleg pivot, clear of the hump.
          if (Math.abs(z - 0.62) < 0.045) withers = Math.max(withers, y);
          if (Math.abs(z) < 0.4) hump = Math.max(hump, y);
          if (z > 1.47 && y > 2) {
            muzzleMin = Math.min(muzzleMin, x);
            muzzleMax = Math.max(muzzleMax, x);
          }
          // The original brush overlapped the near hock in profile. The
          // lower leg below the hip blend and the underside of the barrel
          // must not swing with the tail.
          if ((z < -0.75 && z > -1.11 && y < 0.82) || (Math.abs(z) < 0.18 && y < 1.28)) {
            for (let j = i * 4; j < i * 4 + 4; j++) {
              if (weights[j] < 0.001) continue;
              const bone = mesh.skeleton.bones[joints[j]].name;
              if (Math.abs(z) < 0.18) expect(bone).toBe('Root');
              else expect(bone).toMatch(/^(Upper|Lower|Ankle|Paw)\.H[LR]$/);
            }
          }
          if (y < 0.004) {
            const name = 'Paw.' + (z > 0 ? 'F' : 'H') + (x > 0 ? 'L' : 'R');
            expect(mesh.skeleton.bones[joints[i * 4]].name).toBe(name);
            expect(weights[i * 4]).toBeCloseTo(1);

            const bounds = extent.get(name) ?? [Infinity, -Infinity, Infinity, -Infinity];
            extent.set(name, [
              Math.min(bounds[0], x),
              Math.max(bounds[1], x),
              Math.min(bounds[2], z),
              Math.max(bounds[3], z),
            ]);
          }
        }
        expect(extent.size).toBe(4);
        for (const [left, right, back, front] of extent.values()) {
          // Each padded foot has a contact patch clear of the centreline.
          expect(right - left).toBeGreaterThan(0.04);
          expect(front - back).toBeLessThan(0.32);
          expect(Math.min(Math.abs(left), Math.abs(right))).toBeGreaterThan(0.06);
        }
        expect(lowest).toBeCloseTo(0, 4);
        expect(radius).toBeLessThan(clearanceRadiusMeters);
        expect(Math.abs(withers - withersHeightMeters)).toBeLessThan(0.065);
        expect(hump).toBeGreaterThan(2.28);
        expect(hump).toBeLessThan(2.39);
        expect(ear).toBeGreaterThan(2.48);
        expect(ear).toBeLessThan(2.58);
        expect(Math.abs((muzzleMin + muzzleMax) / 2)).toBeLessThan(0.055);
      } finally {
        container.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
