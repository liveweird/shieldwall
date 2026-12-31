import { readFile } from 'node:fs/promises';
import {
  Matrix,
  Mesh,
  NullEngine,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { expect, it } from 'vitest';
import type { WarDogObservation } from '../../packages/contracts/src/index.js';
import {
  bindDogLeadRing,
  DogLead,
  dogLeadPaths,
  holdsDogLead,
} from '../../src/battlefield/dogLead.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const LOCAL_RING = new Vector3(0, 0.415, 0.388);
const LEVEL = () => 0;

it('drapes the lead past the flank for a handler behind the dog, with both ends fixed', () => {
  const root = Matrix.RotationY(Math.PI);
  root.setTranslation(new Vector3(0, 0, 3.5));
  const transform = (point: Vector3) => Vector3.TransformCoordinates(point, root);
  const localize = (point: Vector3) => Vector3.TransformCoordinates(point, root.clone().invert());
  const grip = transform(new Vector3(0.39, 0.83, -1.32));
  const ring = { point: transform(LOCAL_RING), root };
  const path = dogLeadPaths(grip, new Vector3(-1, 0, 0), ring, LEVEL);
  expect(path).toBeDefined();
  const { line, loop } = path!;
  const localLine = line.map(localize);
  expect(line.at(-1)!.equalsWithEpsilon(ring.point)).toBe(true);
  expect(line[0].equalsWithEpsilon(loop[8])).toBe(true);
  expect(loop[0].equalsWithEpsilon(grip)).toBe(true);
  expect(loop.at(-1)!.equalsWithEpsilon(grip)).toBe(true);
  // The return strand emerges through the thumb opening above the curled fingers.
  const thumb = localize(loop[14]).subtract(localize(grip));
  expect(thumb.z).toBeGreaterThan(0.065);
  expect(thumb.y).toBeGreaterThan(0);
  expect(thumb.x).toBeLessThan(0);
  const alongsideDog = localLine.filter(({ z }) => z > -0.3 && z < 0.28);
  expect(alongsideDog.length).toBeGreaterThan(3);
  expect(Math.min(...alongsideDog.map(({ x }) => x))).toBeGreaterThan(0.18);
  expect(Math.min(...localLine.map(({ y }) => y))).toBeLessThan(LOCAL_RING.y - 0.1);
});

it('keeps the line short when the pair are beside each other and clears uneven ground', () => {
  const root = Matrix.Identity();
  const grip = new Vector3(0.9, 0.83, 0.32);
  const floor = ({ x }: { x: number }) => (x > 0.32 && x < 0.59 ? 0.51 : 0);
  const paths = dogLeadPaths(grip, Vector3.Right(), { point: LOCAL_RING, root }, floor)!;
  expect(paths.line.at(-1)!.equalsWithEpsilon(LOCAL_RING)).toBe(true);
  const overHill = paths.line.filter(({ x }) => floor({ x }) > 0);
  expect(overHill.length).toBeGreaterThan(3);
  expect(overHill.every(({ y }) => y >= 0.565)).toBe(true);
  expect(Math.max(...paths.line.map(({ z }) => z))).toBeLessThan(0.4);
  expect(
    dogLeadPaths(grip, Vector3.Right(), { point: new Vector3(4, 0.4, 0), root }, LEVEL),
  ).toBeUndefined();
});

it('keeps the lead on its current flank while a held dog is between the grip and ring', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const leather = new StandardMaterial('leather', scene);
  const lead = new DogLead(scene, leather, 'handler');
  const ring = { root: Matrix.Identity(), point: LOCAL_RING };
  const sample = (x: number, z: number) => {
    expect(lead.update(new Vector3(x, 0.83, z), Vector3.Right(), ring, LEVEL)).toBe(true);
    return scene
      .getMeshByName('dog-lead-handler')!
      .getVerticesData(VertexBuffer.PositionKind)!
      .slice();
  };
  const flankX = (positions: ArrayLike<number>) => {
    // Sample the centre of the middle cross section of the leather strip.
    const middle = Math.floor(positions.length / 24) * 12;
    return (positions[middle] + positions[middle + 6]) / 2;
  };
  try {
    expect(flankX(sample(0, -1.32))).toBeGreaterThan(0.18);
    const before = sample(-0.034, -1.32);
    const after = sample(-0.036, -1.32);
    expect(flankX(after)).toBeGreaterThan(0.18);
    expect(Math.max(...Array.from(after, (value, i) => Math.abs(value - before[i])))).toBeLessThan(
      0.01,
    );
    expect(flankX(sample(-0.35, -0.82))).toBeGreaterThan(0.18);

    // Once the grip has a clear path to the ring, the dog can be approached
    // from the opposite flank without preserving the old route.
    sample(-0.55, 0.15);
    expect(flankX(sample(-0.35, -0.82))).toBeLessThan(-0.18);
  } finally {
    lead.dispose();
    scene.dispose();
    engine.dispose();
  }
});

it('uses only commandable following and holding observations as joined lead states', () => {
  const dog: WarDogObservation = {
    handlerEntityId: 'handler',
    dogEntityId: 'dog',
    canCommand: true,
    staminaFraction: 1,
    injuryFraction: 0,
    fearFraction: 0,
    mode: 'following',
  };
  expect(holdsDogLead(dog)).toBe(true);
  expect(holdsDogLead({ ...dog, mode: 'holding' })).toBe(true);
  expect(holdsDogLead({ ...dog, canCommand: false })).toBe(false);
  for (const mode of ['released', 'recalling', 'separated'] as const)
    expect(holdsDogLead({ ...dog, mode })).toBe(false);
});

it('follows a real ring vertex through neck and head motion at both detail levels', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    for (const variant of ['', '-low']) {
      const file = new URL(`../../public/assets/dog-collar${variant}.glb`, import.meta.url);
      const container = await loadWarriorContainer(await readFile(file), scene);
      const instance = container.instantiateModelsToScene((name) => `lead-test-${name}`);
      const root = new TransformNode('collared-dog', scene);
      try {
        for (const node of instance.rootNodes) node.parent = root;
        const mesh = scene.getMeshByName('lead-test-DogCollar');
        if (!(mesh instanceof Mesh) || !mesh.skeleton) throw Error('Missing fitted collar');
        const anchor = bindDogLeadRing(mesh);
        expect(anchor).toBeDefined();
        const rest = anchor!();
        expect(Vector3.Distance(rest, LOCAL_RING)).toBeLessThan(0.012);
        root.position.set(13, 0.4, -7);
        root.rotation.y = 1.3;
        const neck = mesh.skeleton.bones.find((bone) => bone.name === 'Neck')!.getTransformNode()!;
        const head = mesh.skeleton.bones.find((bone) => bone.name === 'Head')!.getTransformNode()!;
        neck.rotationQuaternion = Quaternion.RotationYawPitchRoll(0.13, 0.19, 0.1);
        head.rotationQuaternion = Quaternion.RotationYawPitchRoll(-0.15, 0.08, 0.01);
        const point = anchor!();
        expect(
          Vector3.Distance(
            point,
            Vector3.TransformCoordinates(rest, root.computeWorldMatrix(true)),
          ),
        ).toBeGreaterThan(0.009);
        mesh.skeleton.prepare(true);
        const vertices = mesh.getPositionData(true, false)!;
        const world = mesh.computeWorldMatrix(true);
        let nearest = Infinity;
        for (let i = 0; i < vertices.length; i += 3)
          nearest = Math.min(
            nearest,
            Vector3.Distance(
              point,
              Vector3.TransformCoordinates(Vector3.FromArray(vertices, i), world),
            ),
          );
        expect(nearest).toBeLessThan(0.00001);
      } finally {
        instance.dispose();
        root.dispose();
        container.dispose();
      }
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('updates the leather strip in place and releases its meshes when unlinked', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const leather = new StandardMaterial('leather', scene);
  const lead = new DogLead(scene, leather, 'handler');
  const root = Matrix.Identity();
  const grip = new Vector3(0.37, 0.88, -1);
  try {
    expect(lead.update(grip, Vector3.Right(), { root, point: LOCAL_RING }, LEVEL)).toBe(true);
    const line = scene.getMeshByName('dog-lead-handler')!;
    expect(line.isPickable).toBe(false);
    const before = line.getVerticesData(VertexBuffer.PositionKind)!.slice();
    const moved = LOCAL_RING.add(new Vector3(0, 0.05, 0.02));
    expect(lead.update(grip, Vector3.Right(), { root, point: moved }, LEVEL)).toBe(true);
    expect(scene.getMeshByName(line.name)).toBe(line);
    expect(line.getVerticesData(VertexBuffer.PositionKind)).not.toEqual(before);
    expect(lead.update(grip, Vector3.Right(), { root, point: moved.scale(10) }, LEVEL)).toBe(false);
    expect(line.isEnabled()).toBe(false);
  } finally {
    lead.dispose();
    expect(scene.getMeshByName('dog-lead-handler')).toBeNull();
    expect(scene.getMeshByName('dog-lead-loop-handler')).toBeNull();
    scene.dispose();
    engine.dispose();
  }
});
