import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene, VertexBuffer, type AssetContainer } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  applyWarriorAppearance,
  warriorAppearanceIndex,
} from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

function instanceMeshes(container: AssetContainer, prefix: string) {
  const instance = container.instantiateModelsToScene((name) => `${prefix}-${name}`, false);
  const meshes = instance.rootNodes
    .flatMap((node) => [node, ...node.getDescendants(false)])
    .filter((node): node is Mesh => node instanceof Mesh && node.geometry !== null);
  const body = meshes.find((mesh) => mesh.name.endsWith('-Body'));
  if (!body) throw new Error(`${prefix} is missing the fitted body mesh.`);
  return { instance, meshes, body };
}

function vertexData(mesh: Mesh, kind: string): number[] {
  return Array.from(mesh.getVerticesData(kind) ?? []);
}

describe('warrior appearance', () => {
  it('assigns repeatable, varied appearances to neighboring infantry and bowmen', () => {
    for (const formation of ['reed-wall', 'reed-archer', 'hill-wall', 'hill-archer']) {
      const ids = Array.from({ length: 12 }, (_, index) => `${formation}-${index + 1}`);
      const firstPass = ids.map(warriorAppearanceIndex);
      expect(firstPass.every((index) => Number.isInteger(index) && index >= 0 && index < 12)).toBe(
        true,
      );
      expect(new Set(firstPass).size).toBe(12);
      expect(firstPass).toEqual(ids.map(warriorAppearanceIndex));
      expect(firstPass[0]).not.toBe(firstPass[1]);
    }
  });

  it.each(['green-pike', 'green-pike-low'])(
    '%s includes the upper beard in its tint and protects the cheek and collar',
    async (asset) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      try {
        const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const body = container.meshes.find(
          (mesh): mesh is Mesh => mesh.name === 'Body' && mesh instanceof Mesh,
        );
        if (!body) throw new Error('Green Pike body mesh is missing.');
        const strands = new Set<number>(body.metadata.gltf.extras.strands);
        const positions = vertexData(body, VertexBuffer.PositionKind);
        const millimeters = 836 / 1.94;
        const upperBeard: number[] = [];
        const cheeksAndCollar: number[] = [];
        for (let vertex = 0; vertex < positions.length / 3; vertex++) {
          const x = 5 - positions[vertex * 3] * millimeters;
          const y = positions[vertex * 3 + 1] * millimeters - 425;
          const z = positions[vertex * 3 + 2] * millimeters;
          const side = 0.84 * x - 0.54 * z;
          const forward = 0.54 * x + 0.84 * z;
          if (Math.abs(side - 7) < 55 && y > 266 && y < 291 && forward > 66)
            upperBeard.push(vertex);
          if (
            (Math.abs(side - 6) < 31 && y > 308 && y < 332 && forward > 30) ||
            (side > -77 && side < -18 && y > 195 && y < 234 && forward > -28)
          )
            cheeksAndCollar.push(vertex);
        }
        expect(upperBeard.length).toBeGreaterThan(0);
        expect(upperBeard.filter((vertex) => strands.has(vertex)).length).toBeGreaterThan(
          upperBeard.length * 0.8,
        );
        expect(cheeksAndCollar.length).toBeGreaterThan(0);
        expect(cheeksAndCollar.every((vertex) => !strands.has(vertex))).toBe(true);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it.each(['mounted-green-pike', 'cart-driver'])(
    '%s carries the current Green Pike head tint',
    async (asset) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      try {
        async function fittedBody(name: string) {
          const bytes = await readFile(new URL(`../../public/assets/${name}.glb`, import.meta.url));
          const container = await loadWarriorContainer(bytes, scene);
          const body = container.meshes.find(
            (mesh): mesh is Mesh => mesh.name === 'Body' && mesh instanceof Mesh,
          );
          if (!body) throw new Error(`${name} body mesh is missing.`);
          return body;
        }

        const foot = await fittedBody('green-pike');
        const seated = await fittedBody(asset);
        const footUvs = vertexData(foot, VertexBuffer.UVKind);
        const seatedUvs = vertexData(seated, VertexBuffer.UVKind);
        const seatedJoints = vertexData(seated, VertexBuffer.MatricesIndicesKind);
        const seatedWeights = vertexData(seated, VertexBuffer.MatricesWeightsKind);
        const head = seated.skeleton?.bones.find(({ name }) => name === 'Head')?.getIndex();
        if (head === undefined) throw new Error(`${asset} head joint is missing.`);

        // The seated atlas keeps the infantry head in its upper-right third.
        const footHair = new Set<number>(foot.metadata.gltf.extras.strands);
        const seatedHair = new Set<number>(seated.metadata.gltf.extras.strands);
        const expected = new Set<number>();
        const tintedUvs = new Set(
          [...footHair].map((vertex) => {
            const u = Math.fround((2 + footUvs[vertex * 2]) / 3);
            const v = Math.fround(footUvs[vertex * 2 + 1] / 2);
            return `${u},${v}`;
          }),
        );
        for (let vertex = 0; vertex < seatedUvs.length / 2; vertex++) {
          const u = seatedUvs[vertex * 2];
          const v = seatedUvs[vertex * 2 + 1];
          if (
            seatedJoints[vertex * 4] === head &&
            seatedWeights[vertex * 4] === 1 &&
            tintedUvs.has(`${u},${v}`)
          )
            expected.add(vertex);
        }
        expect(expected.size).toBeGreaterThan(0);
        expect(seatedHair).toEqual(expected);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it.each([
    ['green-pike', 'reed-wall', 'infantry'],
    ['green-pike-low', 'reed-wall', 'infantry'],
    ['red-bow', 'hill-archer', 'archer'],
    ['red-bow-low', 'hill-archer', 'archer'],
  ] as const)(
    '%s varies faces without changing source geometry or equipment',
    async (asset, formation, role) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      try {
        const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const first = instanceMeshes(container, 'first');
        const second = instanceMeshes(container, 'second');
        const repeated = instanceMeshes(container, 'repeated');
        try {
          const sourceGeometry = first.body.geometry;
          const sourcePositions = vertexData(first.body, VertexBuffer.PositionKind);
          const sourceColors = vertexData(first.body, VertexBuffer.ColorKind);
          const gear = first.meshes.filter((mesh) => mesh !== first.body);
          const gearGeometry = gear.map((mesh) => mesh.geometry);
          const gearPositions = gear.map((mesh) => vertexData(mesh, VertexBuffer.PositionKind));

          applyWarriorAppearance(container, first.meshes, `${formation}-1`, role);
          applyWarriorAppearance(container, second.meshes, `${formation}-2`, role);
          applyWarriorAppearance(container, repeated.meshes, `${formation}-1`, role);

          expect(vertexData(first.body, VertexBuffer.PositionKind)).not.toEqual(
            vertexData(second.body, VertexBuffer.PositionKind),
          );
          expect(vertexData(first.body, VertexBuffer.ColorKind)).not.toEqual(
            vertexData(second.body, VertexBuffer.ColorKind),
          );
          expect(first.body.geometry).toBe(repeated.body.geometry);
          expect(first.body.geometry).not.toBe(second.body.geometry);
          const sourceBody = container.meshes.find((mesh) => mesh.name === 'Body') as Mesh;
          expect(sourceBody.geometry).toBe(sourceGeometry);
          expect(vertexData(sourceBody, VertexBuffer.PositionKind)).toEqual(sourcePositions);
          expect(vertexData(sourceBody, VertexBuffer.ColorKind)).toEqual(sourceColors);
          expect(gear.map((mesh) => mesh.geometry)).toEqual(gearGeometry);
          expect(gear.map((mesh) => vertexData(mesh, VertexBuffer.PositionKind))).toEqual(
            gearPositions,
          );
        } finally {
          first.instance.dispose();
          second.instance.dispose();
          repeated.instance.dispose();
          container.dispose();
        }
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
});
