import { readFile } from 'node:fs/promises';
import {
  Mesh,
  NullEngine,
  Scene,
  VertexBuffer,
  type AssetContainer,
  type Node,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  applyWarriorAppearance,
  warriorAppearanceIndex,
} from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

type Culture = 'norse' | 'frankish';
type Detail = 'low' | 'high';

function belongsTo(mesh: Mesh, source: string): boolean {
  for (let node: Node | null = mesh; node; node = node.parent) {
    const separator = Math.max(node.name.lastIndexOf('-'), node.name.lastIndexOf('.'));
    if ((separator < 0 ? node.name : node.name.slice(separator + 1)) === source) return true;
  }
  return false;
}

function instanceMeshes(container: AssetContainer, prefix: string) {
  const instance = container.instantiateModelsToScene((name) => `${prefix}${name}`, false);
  const meshes = instance.rootNodes
    .flatMap((node) => [node, ...node.getDescendants(false)])
    .filter((node): node is Mesh => node instanceof Mesh && node.geometry !== null);
  return { instance, meshes };
}

function appearanceMeshes(meshes: readonly Mesh[], detail: Detail): Mesh[] {
  return meshes.filter(
    (mesh) =>
      belongsTo(mesh, 'Body') && (detail === 'low' || mesh.material?.name.endsWith('Complexion')),
  );
}

function vertexData(meshes: readonly Mesh[], kind: string): number[][] {
  return meshes.map((mesh) => Array.from(mesh.getVerticesData(kind) ?? []));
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

  for (const culture of ['norse', 'frankish'] as const satisfies readonly Culture[]) {
    for (const detail of ['low', 'high'] as const satisfies readonly Detail[]) {
      it(`varies ${culture} ${detail} body geometry and colors without changing source or gear`, async () => {
        const engine = new NullEngine();
        const scene = new Scene(engine);
        scene.useRightHandedSystem = true;
        try {
          const asset =
            culture === 'norse'
              ? `warrior-reed-${detail}.glb`
              : `warrior-frankish-reed-${detail}.glb`;
          const bytes = await readFile(new URL(`../../public/assets/${asset}`, import.meta.url));
          const container = await loadWarriorContainer(bytes, scene);
          try {
            const sourceMeshes = container.meshes.filter(
              (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.geometry !== null,
            );
            const sourceGeometry = sourceMeshes.map((mesh) => mesh.geometry);
            const sourcePositions = vertexData(sourceMeshes, VertexBuffer.PositionKind);
            const sourceColors = vertexData(sourceMeshes, VertexBuffer.ColorKind);
            const first = instanceMeshes(container, `${culture}-${detail}-first-`);
            const second = instanceMeshes(container, `${culture}-${detail}-second-`);
            const repeated = instanceMeshes(container, `${culture}-${detail}-repeated-`);
            try {
              const archer = instanceMeshes(container, 'archer-');
              const axeman = instanceMeshes(container, 'axeman-');
              try {
                applyWarriorAppearance(container, archer.meshes, 'reed-wall-1', 'archer');
                applyWarriorAppearance(container, axeman.meshes, 'reed-wall-1', 'axe');
                const bodyIndices = (meshes: Mesh[]) =>
                  meshes
                    .filter((mesh) => belongsTo(mesh, 'Body'))
                    .map((mesh) => mesh.getTotalIndices());
                expect(bodyIndices(archer.meshes)).not.toEqual(bodyIndices(axeman.meshes));
                for (const mesh of [...archer.meshes, ...axeman.meshes]) {
                  if (!belongsTo(mesh, 'Body')) continue;
                  expect(mesh.getTotalIndices() % 3).toBe(0);
                  expect(mesh.getVerticesData(VertexBuffer.ColorKind)?.every(Number.isFinite)).toBe(
                    true,
                  );
                }
              } finally {
                archer.instance.dispose();
                axeman.instance.dispose();
              }
              const firstBody = appearanceMeshes(first.meshes, detail);
              const secondBody = appearanceMeshes(second.meshes, detail);
              const repeatedBody = appearanceMeshes(repeated.meshes, detail);
              expect(firstBody.length).toBeGreaterThan(0);
              expect(secondBody).toHaveLength(firstBody.length);
              expect(repeatedBody).toHaveLength(firstBody.length);
              expect(
                firstBody.every((mesh) => mesh.isVerticesDataPresent(VertexBuffer.ColorKind)),
              ).toBe(true);
              const gear = first.meshes.filter((mesh) => !belongsTo(mesh, 'Body'));
              const gearGeometry = gear.map((mesh) => mesh.geometry);
              const gearPositions = vertexData(gear, VertexBuffer.PositionKind);
              const gearColors = vertexData(gear, VertexBuffer.ColorKind);

              applyWarriorAppearance(container, first.meshes, 'reed-wall-1');
              applyWarriorAppearance(container, second.meshes, 'reed-wall-2');
              applyWarriorAppearance(container, repeated.meshes, 'reed-wall-1');

              expect(vertexData(firstBody, VertexBuffer.PositionKind)).not.toEqual(
                vertexData(secondBody, VertexBuffer.PositionKind),
              );
              expect(vertexData(firstBody, VertexBuffer.ColorKind)).not.toEqual(
                vertexData(secondBody, VertexBuffer.ColorKind),
              );
              for (const [index, mesh] of firstBody.entries()) {
                expect(mesh.geometry).toBe(repeatedBody[index]?.geometry);
                expect(mesh.geometry).not.toBe(secondBody[index]?.geometry);
              }
              expect(vertexData(firstBody, VertexBuffer.PositionKind)).toEqual(
                vertexData(repeatedBody, VertexBuffer.PositionKind),
              );
              expect(vertexData(firstBody, VertexBuffer.ColorKind)).toEqual(
                vertexData(repeatedBody, VertexBuffer.ColorKind),
              );
              for (const [index, mesh] of sourceMeshes.entries()) {
                expect(mesh.geometry).toBe(sourceGeometry[index]);
              }
              expect(vertexData(sourceMeshes, VertexBuffer.PositionKind)).toEqual(sourcePositions);
              expect(vertexData(sourceMeshes, VertexBuffer.ColorKind)).toEqual(sourceColors);
              for (const [index, mesh] of gear.entries()) {
                expect(mesh.geometry).toBe(gearGeometry[index]);
              }
              expect(vertexData(gear, VertexBuffer.PositionKind)).toEqual(gearPositions);
              expect(vertexData(gear, VertexBuffer.ColorKind)).toEqual(gearColors);
            } finally {
              first.instance.dispose();
              second.instance.dispose();
              repeated.instance.dispose();
            }
          } finally {
            container.dispose();
          }
        } finally {
          scene.dispose();
          engine.dispose();
        }
      });
    }
  }
});
