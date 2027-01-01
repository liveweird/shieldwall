import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene, TransformNode, Vector3, VertexBuffer } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { CART_REIN_SIDES, cartDriverPosition } from '../../src/battlefield/cartDriver.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const seats = [
  { profileId: 'cart-v1', footboardY: 0.49, footboardZ: [0.88, 1.12], gripY: [1.19, 1.34] },
  { profileId: 'carriage-v1', footboardY: 0.79, footboardZ: [1.14, 1.4], gripY: [1.49, 1.64] },
] as const;

it.each([
  ['green-pike', 'green-pike'],
  ['green-pike-low', 'green-pike'],
  ['red-pike', 'red-pike'],
  ['red-pike-low', 'red-pike'],
] as const)(
  'rests %s fallback boots on both footboards and reaches the reins',
  async (asset, art) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(new URL(`../../public/assets/${asset}.glb`, import.meta.url));
      const container = await loadWarriorContainer(bytes, scene);
      const prefix = 'fallback-driver-';
      const instance = container.instantiateModelsToScene((name) => prefix + name, false);
      const seat = new TransformNode('vehicle-seat', scene);
      for (const root of instance.rootNodes) root.parent = seat;
      const body = seat
        .getChildMeshes()
        .find(
          (mesh): mesh is Mesh =>
            mesh instanceof Mesh && mesh.name === prefix + 'Body' && mesh.getTotalVertices() > 0,
        )!;
      const rig = new WarriorRig(instance.animationGroups, prefix, art);
      const point = Vector3.Zero();
      const jointIndices = body.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
      const jointWeights = body.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
      for (const { profileId, footboardY, footboardZ, gripY } of seats) {
        seat.position.copyFrom(
          cartDriverPosition({
            profileId,
            positionMeters: { x: 0, y: 0, z: 0 },
            facingRadians: 0,
          }),
        );
        for (const [clip, progress] of [
          ['Idle', 0],
          ['March', 0.63],
        ] as const) {
          rig.apply(clip, progress, 1, undefined, true, false, 0, false, true);
          body.skeleton?.prepare(true);
          const positions = body.getPositionData(true)!;
          const world = body.computeWorldMatrix(true);
          for (const [i, side] of CART_REIN_SIDES.entries()) {
            const label = `${profileId} ${clip} ${side}`;
            const sign = i === 0 ? -1 : 1;
            const foot = body
              .skeleton!.bones.find((bone) => bone.name === `Foot.${side}`)!
              .getIndex();
            let lowest = Infinity;
            let firstContact = Infinity;
            let lastContact = -Infinity;
            for (let offset = 0; offset < positions.length; offset += 3) {
              const joints = (offset / 3) * 4;
              let footWeight = 0;
              for (let lane = joints; lane < joints + 4; lane++)
                if (jointIndices[lane] === foot) footWeight += jointWeights[lane];
              // The pike cloak extends below the seated boots behind the bench.
              if (footWeight < 0.5) continue;
              Vector3.FromArrayToRef(positions, offset, point);
              Vector3.TransformCoordinatesToRef(point, world, point);
              if (point.x * sign <= 0.07) continue;
              lowest = Math.min(lowest, point.y);
              if (
                Math.abs(point.y - footboardY) < 0.028 &&
                point.z > footboardZ[0] &&
                point.z < footboardZ[1]
              ) {
                firstContact = Math.min(firstContact, point.z);
                lastContact = Math.max(lastContact, point.z);
              }
            }
            expect(Math.abs(lowest - footboardY), `${label} boot clearance`).toBeLessThan(0.028);
            expect(lastContact - firstContact, `${label} supported sole length`).toBeGreaterThan(
              0.04,
            );
            const grip = rig.cartReinGrip(side)!;
            expect(grip.y, `${label} grip height`).toBeGreaterThan(gripY[0]);
            expect(grip.y, `${label} grip height`).toBeLessThan(gripY[1]);
            expect(grip.z, `${label} grip ahead of seat`).toBeGreaterThan(footboardZ[0]);
            expect(grip.z, `${label} grip near footboard`).toBeLessThan(footboardZ[1] + 0.14);
            expect(grip.x * sign, `${label} grip clear of torso`).toBeGreaterThan(0.14);
          }
        }
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);
