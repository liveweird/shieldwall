import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Matrix, Mesh, NullEngine, Ray, Scene, Vector3 } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { SEATED_ELEVATION_METERS } from '../../packages/simulation/src/mounts.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
  validateBytes(bytes: Uint8Array): Promise<{
    issues: { numErrors: number; numWarnings: number; messages: unknown[] };
  }>;
};

function posedPositions(mesh: Mesh) {
  mesh.skeleton?.prepare(true);
  const positions = mesh.getPositionData(true);
  if (!positions) throw new Error(`Missing positions for ${mesh.name}`);
  return positions;
}

function stirrupContact(parts: readonly Mesh[], tread: Vector3): number {
  const below = 0.08;
  const ray = new Ray(tread.subtract(new Vector3(0, below, 0)), Vector3.Up(), below * 2);
  let distance = Infinity;
  for (const mesh of parts) {
    const world = mesh.computeWorldMatrix(true);
    const localRay = Ray.Transform(ray, Matrix.Invert(world));
    const positions = posedPositions(mesh);
    const indices = mesh.getIndices()!;
    const corners = [Vector3.Zero(), Vector3.Zero(), Vector3.Zero()] as const;
    for (let i = 0; i < indices.length; i += 3) {
      for (let j = 0; j < corners.length; j++)
        Vector3.FromArrayToRef(positions, indices[i + j] * 3, corners[j]);
      const hit = localRay.intersectsTriangle(...corners);
      if (!hit) continue;
      const contact = localRay.origin.add(localRay.direction.scale(hit.distance));
      const clearance = Vector3.TransformCoordinates(contact, world).y - tread.y;
      distance = Math.min(distance, Math.abs(clearance));
    }
  }
  return distance;
}

it.each(['high', 'low'])(
  'fits the %s mounted Green Pike to the stirrups and keeps a rigid spear through the thrust',
  async (detail) => {
    const asset = detail === 'low' ? 'mounted-green-pike-low.glb' : 'mounted-green-pike.glb';
    const bytes = await readFile(new URL(`../../public/assets/${asset}`, import.meta.url));
    const { issues } = await validateBytes(bytes);
    expect(issues.numErrors + issues.numWarnings, JSON.stringify(issues.messages)).toBe(0);
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const container = await loadWarriorContainer(bytes, scene);
      const prefix = 'mounted-pike-test-';
      const instance = container.instantiateModelsToScene((name) => prefix + name, false);
      try {
        const parts = instance.rootNodes
          .flatMap((node) => [node, ...node.getDescendants()])
          .filter((node): node is Mesh => node instanceof Mesh && node.getTotalVertices() > 0);
        const belongingTo = (name: string) =>
          parts.filter((mesh) => {
            for (let node = mesh.parent; node; node = node.parent)
              if (node.name === prefix + name) return true;
            return mesh.name === prefix + name;
          });
        const body = belongingTo('Body');
        const spear = belongingTo('Spear');
        expect(body.length).toBeGreaterThan(0);
        expect(spear.length).toBeGreaterThan(0);
        expect(belongingTo('Shield').length).toBeGreaterThan(0);
        const joint = (name: string) => {
          const node = scene.getTransformNodeByName(prefix + name);
          if (!node) throw new Error(`Missing ${name} in ${asset}`);
          return node.computeWorldMatrix(true).getTranslation();
        };
        expect(joint('Hips').y).toBeCloseTo(0.96, 1);
        expect(Vector3.Distance(joint('Hand.L'), new Vector3(-0.216, 1.005, 0.339))).toBeLessThan(
          0.015,
        );
        expect(Vector3.Distance(joint('Hand.R'), new Vector3(0.415, 1.41, 0.431))).toBeLessThan(
          0.015,
        );
        const rig = new WarriorRig(instance.animationGroups, prefix, 'mounted-green-pike');
        const pose = (clip: string, progress: number) =>
          rig.apply(clip, progress, 1, undefined, true, false, 0, true);
        pose('Idle', 0);
        const restingHead = joint('Head');
        // A piece of the original horse's ear used to float beyond the spear fist.
        const fist = joint('Hand.R');
        for (const mesh of body) {
          const world = mesh.computeWorldMatrix(true);
          const positions = posedPositions(mesh);
          let front = -Infinity;
          for (let i = 0; i < positions.length; i += 3) {
            const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, i), world);
            front = Math.max(front, point.z);
          }
          expect(front, 'rider geometry beyond the knuckles').toBeLessThan(fist.z + 0.14);
        }
        let tip = { mesh: spear[0], offset: 0, point: new Vector3(0, -Infinity, 0) };
        let butt = { mesh: spear[0], offset: 0, point: new Vector3(0, Infinity, 0) };
        for (const mesh of spear) {
          const world = mesh.computeWorldMatrix(true);
          const positions = posedPositions(mesh);
          for (let offset = 0; offset < positions.length; offset += 3) {
            const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, offset), world);
            if (point.y > tip.point.y) tip = { mesh, offset, point };
            if (point.y < butt.point.y) butt = { mesh, offset, point };
          }
        }
        const length = Vector3.Distance(tip.point, butt.point);
        expect(length, 'mounted spear length in metres').toBeCloseTo(2.2, 1);
        for (const [clip, progress] of [
          ['Idle', 0],
          ['GuardMarch', 0.45],
          ['GuardThrust', 0.65],
          ['Block', 0.27],
          ['Hit', 0.26],
        ] as const) {
          pose(clip, progress);
          if (clip === 'Hit')
            expect(Vector3.Distance(restingHead, joint('Head')), 'mounted recoil').toBeGreaterThan(
              0.01,
            );
          for (const [side, sign] of [
            ['left', -1],
            ['right', 1],
          ] as const) {
            const tread = new Vector3(sign * 0.34, 0.665 - SEATED_ELEVATION_METERS, 0.145);
            expect(stirrupContact(body, tread), `${clip} ${side} boot clearance`).toBeLessThan(
              0.035,
            );
          }
        }
        pose('GuardThrust', 0.65);
        const endpoint = ({ mesh, offset }: typeof tip) =>
          Vector3.TransformCoordinates(
            Vector3.FromArray(posedPositions(mesh), offset),
            mesh.computeWorldMatrix(true),
          );
        expect(endpoint(tip).z - tip.point.z, 'thrust advances the spear tip').toBeGreaterThan(0.2);
        expect(Vector3.Distance(endpoint(tip), endpoint(butt))).toBeCloseTo(length, 4);
      } finally {
        instance.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);
