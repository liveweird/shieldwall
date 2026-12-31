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

const file = (name: string) =>
  readFile(new URL('../../public/assets/' + name + '.glb', import.meta.url));
it.each(['Harness', 'Water'])(
  'fits both %s models to the existing dromedary skeleton',
  async (part) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const role = 'dromedary-' + part.toLowerCase();
    const body = await loadWarriorContainer(await file('bare-dromedary'), scene);
    const radius = animalProfile('dromedary-v1').body.clearanceRadiusMeters;
    try {
      let highHash = '';
      for (const low of [false, true]) {
        const bytes = await file(role + (low ? '-low' : ''));
        const { issues } = await validateBytes(new Uint8Array(bytes));
        expect(
          issues.numErrors + issues.numWarnings,
          JSON.stringify(issues.messages.slice(0, 4)),
        ).toBe(0);
        const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
        expect(gltf.extras.shieldwall).toMatchObject({
          role,
          quality: low ? 'low' : 'high',
          sourceSha256: 'b0278fc2e341f94bc875ca48f2d0b5d03c6507838dc0480799400c2a2461bb6b',
        });
        if (low) expect(gltf.extras.shieldwall.fittedSourceSha256).toBe(highHash);
        else highHash = createHash('sha256').update(bytes).digest('hex');
        expect(gltf.images?.length ?? 0).toBe(low ? 0 : 1);
        const gear = await loadWarriorContainer(bytes, scene);
        try {
          const mesh = gear.meshes.find((m) => m.name === 'Dromedary' + part);
          if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing ' + part);
          expect(mesh.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(low);
          expect(mesh.getTotalIndices() / 3).toBeLessThanOrEqual(low ? 1800 : 16000);
          const bones = mesh.skeleton.bones;
          expect(mesh.skeleton.name).toBe('DromedaryRig');
          expect(bones).toHaveLength(body.skeletons[0].bones.length);
          for (const [i, bone] of body.skeletons[0].bones.entries()) {
            expect(bones[i].name).toBe(bone.name);
            expect(bones[i].getBindMatrix().equalsWithEpsilon(bone.getBindMatrix())).toBe(true);
          }
          const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
          const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
          const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
          const bindings = new Set<string>();
          const bows = new Set<string>();
          const flanks = [new Set<string>(), new Set<string>()];
          let lowest = Infinity,
            highest = -Infinity,
            outer = 0,
            inner = Infinity,
            extent = 0;
          for (let i = 0; i < mesh.getTotalVertices(); i++) {
            const x = positions[i * 3],
              y = positions[i * 3 + 1],
              z = positions[i * 3 + 2];
            // Both the wool and the timber must clear the centre of the hump.
            if (part === 'Harness' && Math.abs(x) < 0.075 && y > 1.86) {
              expect(z < -0.59 || z > 0.19).toBe(true);
              if (y > 2.12 && z > -0.7 && z < 0.32) bows.add(z < 0 ? 'rear' : 'front');
            }
            lowest = Math.min(lowest, y);
            highest = Math.max(highest, y);
            outer = Math.max(outer, Math.abs(x));
            inner = Math.min(inner, Math.abs(x));
            extent = Math.max(extent, Math.hypot(x, z));
            for (let j = 4 * i; j < 4 * i + 4; j++)
              if (weights[j] > 0) bindings.add(bones[joints[j]].name);
            if (part === 'Water')
              flanks[Number(x > 0)].add([Math.abs(x), y, z].map((n) => n.toFixed(4)).join(','));
          }
          expect(extent).toBeLessThan(radius);
          if (part === 'Water') {
            // Both loaded flasks and their slings match, clear the legs and stay below the hump.
            expect(bindings).toEqual(new Set(['Root']));
            expect(inner).toBeGreaterThan(0.23);
            expect(outer).toBeGreaterThan(0.56);
            expect(outer).toBeLessThan(0.65);
            expect(lowest).toBeGreaterThan(1.15);
            expect(highest).toBeLessThan(2.12);
            expect(flanks[0].size).toBeGreaterThan(200);
            expect([...flanks[0]].filter((p) => !flanks[1].has(p)).length).toBe(0);
            expect(flanks[0].size).toBe(flanks[1].size);
          } else {
            expect(bows).toEqual(new Set(['front', 'rear']));
            expect(bindings).toEqual(new Set(['Root', 'Neck', 'Head']));
            expect(outer).toBeLessThan(0.43);
            expect(lowest).toBeCloseTo(1.11, 1);
            expect(highest).toBeCloseTo(2.47, 1);
          }
        } finally {
          gear.dispose();
        }
      }
    } finally {
      body.dispose();
      scene.dispose();
      engine.dispose();
    }
  },
);
