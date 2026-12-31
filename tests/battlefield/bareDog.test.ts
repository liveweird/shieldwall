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

it('keeps both fitted dog silhouettes in metres, with four grounded, independent paws', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const { clearanceRadiusMeters, withersHeightMeters } = animalProfile('dog-v1').body;
  try {
    let sourceHash = '';
    for (const low of [false, true]) {
      const file = low ? 'bare-dog-low.glb' : 'bare-dog.glb';
      const bytes = await readFile(new URL('../../public/assets/' + file, import.meta.url));
      const { issues } = await validateBytes(new Uint8Array(bytes));
      expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(gltf.extras.shieldwall.quality).toBe(low ? 'low' : 'high');
      if (low) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(sourceHash);
      else sourceHash = createHash('sha256').update(bytes).digest('hex');
      expect(gltf.images?.length ?? 0).toBe(low ? 0 : 3);
      const container = await loadWarriorContainer(new Uint8Array(bytes), scene);
      try {
        const mesh = container.meshes.find((m) => m.name === 'DogBody');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing skinned dog body');
        expect(mesh.skeleton.name).toBe('DogRig');
        expect(mesh.skeleton.bones).toHaveLength(20);
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(low ? 4500 : 45000);
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;

        const extent = new Map<string, number[]>();
        let radius = 0,
          withers = 0,
          ear = 0,
          lowest = Infinity;
        for (let i = 0; i < mesh.getTotalVertices(); i++) {
          const x = positions[i * 3],
            y = positions[i * 3 + 1],
            z = positions[i * 3 + 2];
          lowest = Math.min(lowest, y);
          ear = Math.max(ear, y);
          radius = Math.max(radius, Math.hypot(x, z));
          if (Math.abs(z - 0.106) < 0.02) withers = Math.max(withers, y);
          if (y < 0.003) {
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
          // A toe pulled into the body's centreline distorts the back paw.
          expect(right - left).toBeGreaterThan(0.022);
          expect(front - back).toBeLessThan(0.115);
          expect(Math.min(Math.abs(left), Math.abs(right))).toBeGreaterThan(0.028);
        }
        expect(lowest).toBeCloseTo(0, 4);
        expect(radius).toBeLessThan(clearanceRadiusMeters);
        expect(Math.abs(withers - withersHeightMeters)).toBeLessThan(0.01);
        expect(ear).toBeGreaterThan(0.77);
        expect(ear).toBeLessThan(0.84);
      } finally {
        container.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
