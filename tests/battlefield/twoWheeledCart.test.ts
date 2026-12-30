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

const profiles = [
  {
    asset: 'two-wheeled-cart',
    body: 'CartBody',
    axles: [['Wheel', -0.23]],
    radius: 0.48,
    track: 0.565,
    tip: [0.36, 0.5, 2.55],
    floor: 0.59,
    bench: 0.89,
    seatZ: 0.605,
    step: 0.49,
    footZ: 0.96,
    budget: [4500, 36500],
  },
  {
    asset: 'four-wheeled-carriage',
    body: 'CarriageBody',
    axles: [
      ['Wheel.Front', 0.553],
      ['Wheel.Rear', -0.806],
    ],
    radius: 0.62,
    track: 0.679,
    tip: [0.38, 0.72, 2.9],
    floor: 0.8,
    bench: 1.19,
    seatZ: 0.905,
    step: 0.79,
    footZ: 1.35,
    budget: [7400, 55000],
  },
] as const;
for (const profile of profiles) {
  it.each(['high', 'low'])(
    'fits the %s ' + profile.asset + ' to its axles, seat and footboard',
    async (detail) => {
      const low = detail === 'low';
      const file = profile.asset + (low ? '-low' : '') + '.glb';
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
          profile.body,
          'Shaft.L',
          'Shaft.R',
          ...profile.axles.flatMap(([part]) => [part + '.L', part + '.R']),
        ]);
        expect(
          parts.reduce((count, mesh) => count + mesh.getTotalIndices() / 3, 0),
        ).toBeLessThanOrEqual(profile.budget[low ? 0 : 1]);
        for (const part of parts) {
          expect(part.skeleton).toBeNull();
          expect(part.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(low);
          expect(part.isVerticesDataPresent(VertexBuffer.UVKind)).toBe(!low);
        }
        const mesh = (name: string) => parts.find((part) => part.name === name)!;
        const frame = mesh(profile.body);
        frame.computeWorldMatrix(true);
        function surface(x: number, z: number) {
          const hit = frame.intersects(new Ray(new Vector3(x, 1.5, z), Vector3.Down()));
          if (!hit.pickedPoint) throw Error('Cart has no supporting plank at ' + [x, z]);
          return hit.pickedPoint.y;
        }
        if (profile.body === 'CarriageBody') {
          const box = frame.getBoundingInfo().boundingBox;
          // The discarded fifth wheel hung below the underframe. The white
          // blob filled one opening between the centre brace and corner post.
          expect(box.minimum.y).toBeGreaterThan(0.42);
          expect(box.maximum.y).toBeCloseTo(2.4, 1);
          for (const x of [-0.25, 0.25]) {
            const opening = new Ray(new Vector3(x, 1.37, -1.7), new Vector3(0, 0, 1), 0.6);
            expect(frame.intersects(opening).hit).toBe(false);
          }
        }
        for (const side of [-1, 1]) {
          expect(Math.abs(surface(0.18 * side, -0.41) - profile.floor)).toBeLessThan(0.025);
          expect(Math.abs(surface(0.13 * side, profile.seatZ) - profile.bench)).toBeLessThan(0.025);
          expect(Math.abs(surface(0.2 * side, profile.footZ) - profile.step)).toBeLessThan(0.025);
          const suffix = side === 1 ? '.L' : '.R';
          for (const [part, z] of profile.axles) {
            const wheel = mesh(part + suffix);
            expect(wheel.position.asArray()).toEqual([side * profile.track, profile.radius, z]);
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
            expect(Math.max(...heights)).toBeLessThan(profile.radius + 0.006);
            expect(Math.min(...heights)).toBeGreaterThan(profile.radius - (low ? 0.015 : 0.007));
          }
          const shaft = mesh('Shaft' + suffix);
          const tip = Vector3.TransformCoordinates(
            new Vector3(0, 0, 1),
            shaft.computeWorldMatrix(true),
          );
          expect(
            tip.equalsWithEpsilon(
              new Vector3(side * profile.tip[0], profile.tip[1], profile.tip[2]),
              0.0001,
            ),
          ).toBe(true);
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
    },
  );
}
