import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import {
  DirectionalLight,
  FreeCamera,
  Matrix,
  Mesh,
  type Node,
  NullEngine,
  Ray,
  Scene,
  ShadowGenerator,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { expect, it, vi } from 'vitest';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { SEATED_ELEVATION_METERS } from '../../packages/simulation/src/mounts.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';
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

// Sample the face in shield space before any clip rotates the left hand.
function expectSteppedCross(mesh: Mesh) {
  const centre = new Vector3(-0.505, 1.137, 0.005);
  const normal = new Vector3(-0.982, 0.035, 0.19).normalize();
  const forward = new Vector3(0.19, 0, 0.982).normalize();
  const up = Vector3.Cross(normal, forward).normalize();
  const colors = mesh.getVerticesData('color')!;
  const stride = colors.length / mesh.getTotalVertices();
  const positions = posedPositions(mesh);
  const indices = mesh.getIndices()!;
  function sample(u: number, v: number) {
    const start = centre.add(forward.scale(u)).add(up.scale(v)).add(normal.scale(0.1));
    const ray = new Ray(start, normal.negate());
    let nearest = Infinity,
      red = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      const hit = ray.intersectsTriangle(
        Vector3.FromArray(positions, a * 3),
        Vector3.FromArray(positions, b * 3),
        Vector3.FromArray(positions, c * 3),
      );
      if (!hit || hit.bu === null || hit.bv === null || hit.distance >= nearest) continue;
      nearest = hit.distance;
      red =
        colors[a * stride] * hit.bu +
        colors[b * stride] * hit.bv +
        colors[c * stride] * (1 - hit.bu - hit.bv);
    }
    expect(nearest).toBeLessThan(0.11);
    return red;
  }
  for (const sign of [-1, 1]) {
    expect(sample(0.31 * sign, 0.015)).toBeGreaterThan(2.5 * sample(0.25 * sign, 0.015));
    expect(sample(0.015, 0.31 * sign)).toBeGreaterThan(2.5 * sample(0.015, 0.25 * sign));
    expect(sample(0.14 * sign, 0.135)).toBeGreaterThan(2.5 * sample(0.22 * sign, 0.22));
  }
}

it.each([
  ['mounted-green-pike', 'high'],
  ['mounted-green-pike', 'low'],
  ['mounted-red-pike', 'high'],
  ['mounted-red-pike', 'low'],
] as const)(
  'fits the %s %s rider to the stirrups and keeps a rigid spear through the thrust',
  async (art, detail) => {
    const asset = art + (detail === 'low' ? '-low.glb' : '.glb');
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
        if (art === 'mounted-red-pike' && detail === 'low') {
          // A single simplification pass used to spend nearly the whole
          // budget on the seams and collapse the helmet to a point.
          let helmetVertices = 0;
          for (const mesh of body) {
            const positions = posedPositions(mesh);
            for (let i = 1; i < positions.length; i += 3) if (positions[i] > 1.77) helmetVertices++;
          }
          expect(helmetVertices).toBeGreaterThan(50);
          expect(
            parts.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0),
          ).toBeLessThanOrEqual(4500);
          expectSteppedCross(belongingTo('Shield')[0]);
        }
        const rig = new WarriorRig(instance.animationGroups, prefix, art);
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

it.each(['green', 'red'] as const)(
  'keeps the mounted %s pike in contact with rendered tack through moving poses',
  async (faction) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const camera = new FreeCamera('view', new Vector3(0, 0, 4), scene);
    const light = new DirectionalLight('sun', new Vector3(-1, -2, 1), scene);
    const shadows = new ShadowGenerator(256, light);
    const riderRoot = new TransformNode('rider', scene);
    const art = `mounted-${faction}-pike`;
    const horseId = 'mount';
    const prefix = 'rider-';
    const hand = () => scene.getTransformNodeByName(prefix + 'Hand.L')!;
    const visuals = new AnimalVisuals(scene, shadows, undefined, () =>
      hand().computeWorldMatrix(true).getTranslation(),
    );
    const roles = new Map([[horseId, 'riding']] as const);
    const riders = new Map([[horseId, 'rider']] as const);
    function poseScene(contact: AnimalContact) {
      visuals.update([contact], roles, riders);
      riderRoot.position.set(
        contact.positionMeters.x,
        contact.positionMeters.y + SEATED_ELEVATION_METERS + visuals.horseBobMeters(horseId),
        contact.positionMeters.z,
      );
      riderRoot.rotation.y = contact.facingRadians;
      camera.getViewMatrix(true);
      scene.onBeforeRenderObservable.notifyObservers(scene);
    }
    vi.stubGlobal('fetch', async (path: string) => {
      const bytes = await readFile(new URL('../../public' + path, import.meta.url));
      return new Response(new Uint8Array(bytes));
    });
    try {
      for (const [detail, distance] of [
        ['high', 4],
        ['low', 25],
      ] as const) {
        camera.position.z = distance;
        const asset = art + (detail === 'low' ? '-low.glb' : '.glb');
        const bytes = await readFile(new URL(`../../public/assets/${asset}`, import.meta.url));
        const container = await loadWarriorContainer(bytes, scene);
        const instance = container.instantiateModelsToScene((name) => prefix + name, false);
        try {
          for (const root of instance.rootNodes) root.parent = riderRoot;
          const parts = riderRoot.getChildMeshes().filter((mesh): mesh is Mesh => {
            if (!(mesh instanceof Mesh) || !mesh.getTotalVertices()) return false;
            for (let node: Node | null = mesh; node; node = node.parent)
              if (node.name === prefix + 'Body') return true;
            return false;
          });
          expect(parts.length).toBeGreaterThan(0);
          const rig = new WarriorRig(instance.animationGroups, prefix, art);
          let tick = 0;
          for (const [clip, progress, gait, speed, yaw, defense] of [
            ['Guard', 0, 'stand', 0, 0, 0],
            ['GuardMarch', 0.26, 'walk', 1, 0.33, 0],
            ['GuardMarch', 0.47, 'trot', 2, 0.81, 0],
            ['GuardMarch', 0.72, 'canter', 3, 1.27, 0],
            ['GuardThrust', 0.4, 'canter', 3, 1.74, 0],
            ['Thrust', 0.65, 'canter', 3, 2.14, 0],
            ['Block', 0.48, 'walk', 1, 2.5, 0.45],
            ['Hit', 0.26, 'walk', 1, 2.68, 0],
          ] as const) {
            rig.apply(clip, progress, 1, undefined, true, false, defense, true);
            const contact: AnimalContact = {
              entityId: horseId,
              profileId: 'horse-v1',
              species: 'horse',
              body: animalProfile('horse-v1').body,
              positionMeters: { x: tick * 0.04, y: tick * 0.009, z: tick * 0.06 },
              facingRadians: yaw,
              activity: 'ridden',
              gait,
              speedMetersPerSecond: speed,
              observedTick: tick++,
              visibility: 'visible',
            };
            if (tick === 1) {
              await vi.waitFor(
                () => {
                  poseScene(contact);
                  expect(visuals.telemetry().horseTack).toBe(detail);
                },
                { timeout: 5000 },
              );
            } else poseScene(contact);
            const tack = scene.getMeshByName(`horse-${horseId}-${detail}-tack-RidingTack`);
            if (!(tack instanceof Mesh) || !tack.skeleton) throw new Error('Missing riding tack');
            const grip = hand().computeWorldMatrix(true).getTranslation();
            const bind = tack.getVerticesData(VertexBuffer.PositionKind)!;
            const joints = tack.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
            const weights = tack.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
            const positions = posedPositions(tack);
            const world = tack.computeWorldMatrix(true);
            let endVertices = 0;
            let gap = 0;
            for (let i = 0; i < tack.getTotalVertices(); i++) {
              if (
                tack.skeleton.bones[joints[i * 4]].name !== 'Rein' ||
                weights[i * 4] < 0.99 ||
                bind[i * 3 + 1] < 1.34
              )
                continue;
              const end = Vector3.TransformCoordinates(Vector3.FromArray(positions, i * 3), world);
              gap = Math.max(gap, Vector3.Distance(end, grip));
              endVertices++;
            }
            expect(endVertices, `${asset} rein ends`).toBeGreaterThan(0);
            expect(gap, `${asset} ${clip} rein end clearance`).toBeLessThan(0.035);
            for (const side of ['L', 'R']) {
              const tread = tack.skeleton.bones
                .find((bone) => bone.name === `Iron.${side}`)!
                .getTransformNode()!
                .computeWorldMatrix(true)
                .getTranslation();
              expect(
                stirrupContact(parts, tread),
                `${asset} ${clip} ${side} boot clearance`,
              ).toBeLessThan(0.035);
            }
          }
        } finally {
          instance.dispose();
          container.dispose();
        }
      }
    } finally {
      vi.unstubAllGlobals();
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
    }
  },
  30_000,
);
