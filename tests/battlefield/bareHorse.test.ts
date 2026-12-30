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

it('keeps both fitted horse silhouettes in metres, with four grounded, independent hooves', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const { clearanceRadiusMeters, withersHeightMeters } = animalProfile('horse-v1').body;
  try {
    let sourceHash = '';
    for (const low of [false, true]) {
      const file = low ? 'bare-horse-low.glb' : 'bare-horse.glb';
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
        const mesh = container.meshes.find((m) => m.name === 'HorseBody');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing skinned horse body');
        expect(mesh.skeleton.name).toBe('HorseRig');
        expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(low ? 4500 : 45000);
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
        const soles = new Set<string>();
        let radius = 0,
          back = 0,
          ear = 0,
          lowest = Infinity;
        for (let i = 0; i < mesh.getTotalVertices(); i++) {
          const x = positions[i * 3],
            y = positions[i * 3 + 1],
            z = positions[i * 3 + 2];
          lowest = Math.min(lowest, y);
          ear = Math.max(ear, y);
          radius = Math.max(radius, Math.hypot(x, z));
          if (Math.abs(z) < 0.08) back = Math.max(back, y);
          if (y < 0.003) {
            const name = 'Hoof.' + (z > 0 ? 'F' : 'H') + (x > 0 ? 'L' : 'R');
            expect(mesh.skeleton.bones[joints[i * 4]].name).toBe(name);
            expect(weights[i * 4]).toBeCloseTo(1);
            soles.add(name);
          }
        }
        expect(soles.size).toBe(4);
        expect(lowest).toBeCloseTo(0, 4);
        expect(radius).toBeLessThan(clearanceRadiusMeters);
        expect(Math.abs(back - withersHeightMeters)).toBeLessThan(0.08);
        expect(ear).toBeGreaterThan(1.7);
        expect(ear).toBeLessThan(1.9);
      } finally {
        container.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
