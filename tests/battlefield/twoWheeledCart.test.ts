import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Ray, Scene, Vector3, VertexBuffer } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: { numErrors: number; numWarnings: number; messages: unknown[] };
  }>;
};

it.each(['high', 'low'])('fits the %s cart to its axle, seat and footboard', async (detail) => {
  const low = detail === 'low';
  const file = 'two-wheeled-cart' + (low ? '-low' : '') + '.glb';
  const bytes = await readFile(new URL('../../public/assets/' + file, import.meta.url));
  const { issues } = await validateBytes(new Uint8Array(bytes));
  expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const cart = await loadWarriorContainer(bytes, scene);
    const parts = cart.meshes.filter(
      (part): part is Mesh => part instanceof Mesh && part.getTotalVertices() > 0,
    );
    expect(parts.map((part) => part.name).sort()).toEqual([
      'CartBody',
      'Shaft.L',
      'Shaft.R',
      'Wheel.L',
      'Wheel.R',
    ]);
    expect(
      parts.reduce((count, mesh) => count + mesh.getTotalIndices() / 3, 0),
    ).toBeLessThanOrEqual(low ? 4500 : 36500);
    for (const part of parts) {
      expect(part.skeleton).toBeNull();
      expect(part.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(low);
      expect(part.isVerticesDataPresent(VertexBuffer.UVKind)).toBe(!low);
    }
    const mesh = (name: string) => parts.find((part) => part.name === name)!;
    const frame = mesh('CartBody');
    frame.computeWorldMatrix(true);
    function surface(x: number, z: number) {
      const hit = frame.intersects(new Ray(new Vector3(x, 2, z), Vector3.Down()));
      if (!hit.pickedPoint) throw Error('Cart has no supporting plank at ' + [x, z]);
      return hit.pickedPoint.y;
    }
    for (const side of [-1, 1]) {
      expect(Math.abs(surface(0.18 * side, -0.41) - 0.59)).toBeLessThan(0.025);
      expect(Math.abs(surface(0.13 * side, 0.605) - 0.89)).toBeLessThan(0.025);
      expect(Math.abs(surface(0.15 * side, 0.96) - 0.49)).toBeLessThan(0.025);
      const suffix = side === 1 ? '.L' : '.R';
      const wheel = mesh('Wheel' + suffix);
      expect(wheel.position.asArray()).toEqual([side * 0.565, 0.48, -0.23]);
      const points = wheel.getVerticesData(VertexBuffer.PositionKind)!;
      // A bracket included in the tyre cut can make the radius correct
      // at rest but lift the hub once per turn. Check the full rotation.
      const heights = Array.from({ length: 72 }, (_, k) => {
        const angle = (k * Math.PI) / 36;
        const sin = Math.sin(angle),
          cos = Math.cos(angle);
        let height = 0;
        for (let i = 0; i < points.length; i += 3)
          height = Math.max(height, points[i + 1] * cos + points[i + 2] * sin);
        return height;
      });
      expect(Math.max(...heights)).toBeLessThan(0.486);
      expect(Math.min(...heights)).toBeGreaterThan(low ? 0.465 : 0.473);
      const shaft = mesh('Shaft' + suffix);
      const tip = Vector3.TransformCoordinates(
        new Vector3(0, 0, 1),
        shaft.computeWorldMatrix(true),
      );
      expect(tip.equalsWithEpsilon(new Vector3(side * 0.36, 0.5, 2.55), 0.0001)).toBe(true);
      const { minimum, maximum } = shaft.getBoundingInfo().boundingBox;
      expect(minimum.z).toBeLessThan(0);
      expect(maximum.z).toBeGreaterThan(1);
      expect(maximum.z).toBeLessThan(1.06);
    }
    cart.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
