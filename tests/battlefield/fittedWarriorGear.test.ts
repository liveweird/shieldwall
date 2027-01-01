import { readFile } from 'node:fs/promises';
import {
  Mesh,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
  type Node,
} from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import {
  adaptFittedWarriorGear,
  createStowedSpear,
} from '../../src/battlefield/fittedWarriorGear.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

function nodesIn(roots: readonly Node[]): Node[] {
  return roots.flatMap((root) => [root, ...root.getDescendants(false)]);
}

describe('fitted warrior gear', () => {
  it.each(['green-pike', 'red-pike', 'green-pike-low', 'red-pike-low'])(
    'fits the Frankish spear length and reach from the grip on %s',
    async (file) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const prefix = 'test-';
      try {
        const bytes = await readFile(new URL(`../../public/assets/${file}.glb`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => prefix + name, false);
        const nodes = nodesIn(instance.rootNodes);
        const hand = nodes.find((node) => node.name === prefix + 'Hand.R') as TransformNode;
        const shaft = nodes.find(
          (node): node is Mesh => node instanceof Mesh && node.name === prefix + 'Spear',
        )!;
        hand.computeWorldMatrix(true);
        const pivot = Vector3.TransformCoordinates(
          hand.getAbsolutePosition(),
          shaft.computeWorldMatrix(true).clone().invert(),
        );
        const gripHeights = () =>
          Array.from(shaft.getVerticesData(VertexBuffer.PositionKind)!).filter(
            (height, index) => index % 3 === 1 && Math.abs(height - pivot.y) <= 0.18,
          );
        const originalGrip = gripHeights();
        expect(originalGrip.length).toBeGreaterThan(0);
        adaptFittedWarriorGear({
          rootNodes: instance.rootNodes,
          prefix,
          culture: 'frankish',
          faction: file.startsWith('green') ? 'reed' : 'hill',
          weaponKind: 'spear',
          ranged: false,
          shield: true,
        });
        expect(gripHeights()).toEqual(originalGrip);
        shaft.computeWorldMatrix(true);
        const bounds = shaft.getBoundingInfo().boundingBox;
        expect(bounds.maximumWorld.y - bounds.minimumWorld.y).toBeCloseTo(2.15, 3);
        expect(bounds.maximumWorld.y - hand.getAbsolutePosition().y).toBeCloseTo(1.6, 3);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
  it.each([
    ['green-bow', 'green-bow'],
    ['red-bow-low', 'red-bow'],
  ] as const)(
    'fits a measured Frankish spear while keeping the fitted bow and shield on %s',
    async (file, art) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const prefix = 'test-';
      try {
        const bytes = await readFile(new URL(`../../public/assets/${file}.glb`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => prefix + name, false);
        const before = nodesIn(instance.rootNodes);
        const findMesh = (name: string) =>
          before.find((node): node is Mesh => node instanceof Mesh && node.name === prefix + name)!;
        const sourceShield = findMesh('Shield');
        const sourceBow = findMesh('Bow');
        expect(sourceShield).toBeInstanceOf(Mesh);
        expect(sourceBow).toBeInstanceOf(Mesh);
        const sourceShieldGeometry = sourceShield.geometry;
        const sourceBowGeometry = sourceBow.geometry;

        adaptFittedWarriorGear({
          rootNodes: instance.rootNodes,
          prefix,
          culture: 'frankish',
          faction: art.startsWith('green') ? 'reed' : 'hill',
          weaponKind: 'spear',
          ranged: true,
          shield: true,
        });

        const after = nodesIn(instance.rootNodes);
        const spear = after.find((node) => node.name === prefix + 'Spear') as TransformNode;
        expect(spear).toBeInstanceOf(TransformNode);
        expect(spear.parent?.name).toBe(prefix + 'Hand.R');
        const extents = spear.getChildMeshes().flatMap((mesh) => {
          const points = mesh.getVerticesData(VertexBuffer.PositionKind);
          return points ? Array.from(points).filter((_, index) => index % 3 === 1) : [];
        });
        expect(Math.max(...extents) - Math.min(...extents)).toBeCloseTo(2.15);
        const rig = new WarriorRig(instance.animationGroups, prefix, art);
        rig.apply('Guard', 0, 1);
        spear.computeWorldMatrix(true);
        const guard = spear.getAbsolutePosition().clone();
        rig.apply('Thrust', 0.44, 1);
        spear.computeWorldMatrix(true);
        expect(spear.getAbsolutePosition().subtract(guard).length()).toBeGreaterThan(0.1);
        expect(after.filter((node) => node.name === prefix + 'Bow')).toHaveLength(
          before.filter((node) => node.name === prefix + 'Bow').length,
        );
        expect(sourceBow.geometry).toBe(sourceBowGeometry);
        expect(sourceShield.geometry).not.toBe(sourceShieldGeometry);
        const shieldHeight = sourceShield.getBoundingInfo().boundingBox.extendSize.y * 2;
        expect(shieldHeight).toBeCloseTo(0.84, 2);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('adds a belt knife and ranged gear to a fitted fallback body without changing its shield', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const prefix = 'fallback-';
    try {
      const bytes = await readFile(
        new URL('../../public/assets/green-pike-low.glb', import.meta.url),
      );
      const container = await loadWarriorContainer(bytes, scene);
      const instance = container.instantiateModelsToScene((name) => prefix + name, false);
      const originalShield = nodesIn(instance.rootNodes).filter(
        (node) => node.name === prefix + 'Shield',
      );
      const options = {
        rootNodes: instance.rootNodes,
        prefix,
        culture: 'norse',
        faction: 'reed',
        weaponKind: 'dagger',
        ranged: true,
        shield: true,
      } as const;
      adaptFittedWarriorGear(options);
      adaptFittedWarriorGear(options);
      const nodes = nodesIn(instance.rootNodes);
      for (const [part, joint] of [
        ['Dagger', 'Hand.R'],
        ['Bow', 'Hand.L'],
        ['Quiver', 'Chest'],
      ]) {
        const pieces = nodes.filter((node) => node.name === prefix + part);
        expect(pieces).toHaveLength(1);
        expect(pieces[0].parent?.name).toBe(prefix + joint);
        expect(pieces[0].getChildMeshes().length).toBeGreaterThan(0);
      }
      expect(nodes.filter((node) => node.name === prefix + 'Shield')).toEqual(originalShield);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('shares measured stowed spear geometry and fits diagonally above the feet', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const left = new TransformNode('warrior-first', scene);
      const right = new TransformNode('warrior-second', scene);
      const first = createStowedSpear(left, 'frankish');
      const second = createStowedSpear(right, 'frankish');
      expect(first.parent).toBe(left);
      expect(second.parent).toBe(right);
      expect(first.geometry).toBe(second.geometry);
      const bounds = first.getBoundingInfo().boundingBox;
      expect(bounds.minimum.y).toBeGreaterThan(0.1);
      expect(bounds.maximum.y).toBeGreaterThan(2);
      expect(bounds.maximum.z).toBeLessThan(-0.45);
      expect(bounds.maximum.x - bounds.minimum.x).toBeGreaterThan(0.9);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
