import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Mesh, NullEngine, Scene, VertexBuffer } from '@babylonjs/core';
import { expect, it } from 'vitest';
import { applyWarriorAppearance } from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer } from '../../src/battlefield/warriorRig.js';

const assets = new URL('../../public/assets/', import.meta.url);

interface FittedModel {
  extras: { shieldwall: { fittedSourceSha256?: string; quality?: string; faction?: string } };
  nodes: { name: string; extras?: { strands?: number[] } }[];
  meshes: { name: string; primitives: { indices: number }[] }[];
  accessors: { count: number }[];
  skins: { joints: number[]; skeleton: number }[];
  animations: { name: string; channels: unknown[] }[];
}

function fittedModel(bytes: Buffer): FittedModel {
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as FittedModel;
}

it.each([
  { asset: 'green-pike', faction: 'reed' },
  { asset: 'green-axe', faction: 'reed' },
  { asset: 'green-bow', faction: 'reed' },
  { asset: 'green-sword', faction: 'reed' },
  { asset: 'red-pike', faction: 'hill' },
  { asset: 'red-axe', faction: 'hill' },
  { asset: 'red-bow', faction: 'hill' },
  { asset: 'red-sword', faction: 'hill' },
])('keeps the fitted $asset rig in a reduced asset', async ({ asset, faction }) => {
  const [highBytes, lowBytes] = await Promise.all([
    readFile(new URL(`${asset}.glb`, assets)),
    readFile(new URL(`${asset}-low.glb`, assets)),
  ]);
  const high = fittedModel(highBytes);
  const low = fittedModel(lowBytes);
  expect(high.extras.shieldwall.faction).toBe(faction);
  expect(low.extras.shieldwall).toMatchObject({
    faction,
    quality: 'low',
    fittedSourceSha256: createHash('sha256').update(highBytes).digest('hex'),
  });
  expect(low.nodes.map(({ name }) => name)).toEqual(high.nodes.map(({ name }) => name));
  expect(low.meshes.map(({ name }) => name)).toEqual(high.meshes.map(({ name }) => name));
  expect(low.skins.map(({ joints, skeleton }) => ({ joints, skeleton }))).toEqual(
    high.skins.map(({ joints, skeleton }) => ({ joints, skeleton })),
  );
  expect(low.animations.map(({ name, channels }) => ({ name, channels }))).toEqual(
    high.animations.map(({ name, channels }) => ({ name, channels })),
  );
  const triangles = low.meshes
    .flatMap(({ primitives }) => primitives)
    .reduce((count, { indices }) => count + low.accessors[indices].count / 3, 0);
  expect(triangles).toBeLessThanOrEqual(5_000);
  expect(lowBytes.length).toBeLessThan(highBytes.length / 8);
});

it.each([
  { asset: 'green-pike-low', entity: 'reed-wall-2', role: 'infantry' },
  { asset: 'red-pike-low', entity: 'hill-wall-3', role: 'infantry' },
  { asset: 'red-axe-low', entity: 'hill-reserve-2', role: 'axe' },
  { asset: 'red-bow-low', entity: 'hill-bowmen-1', role: 'archer' },
  { asset: 'red-sword-low', entity: 'hill-reserve-2', role: 'infantry' },
] as const)(
  'preserves baked costume colors while varying hair in $asset',
  async ({ asset, entity, role }) => {
    const bytes = await readFile(new URL(`${asset}.glb`, assets));
    const strands = new Set(
      fittedModel(bytes).nodes.find(({ name }) => name === 'Body')?.extras?.strands,
    );
    expect(strands.size).toBeGreaterThan(0);
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const container = await loadWarriorContainer(new Uint8Array(bytes), scene);
      const instance = container.instantiateModelsToScene((name) => `distant-${name}`, false);
      try {
        const body = instance.rootNodes
          .flatMap((node) => [node, ...node.getDescendants(false)])
          .find((node): node is Mesh => node instanceof Mesh && node.name === 'distant-Body');
        if (!body) throw new Error('Missing low-detail Body mesh');
        const readColors = () => {
          const colors = body.getVerticesData(VertexBuffer.ColorKind);
          if (!colors) throw new Error('Missing baked costume colors');
          return [...colors];
        };
        const stride = body.getVertexBuffer(VertexBuffer.ColorKind)!.getSize();
        const original = readColors();
        applyWarriorAppearance(container, [body], entity, role);
        const varied = readColors();
        expect(varied).not.toEqual(original);
        for (let offset = 0; offset < original.length; offset++) {
          if (!strands.has(Math.floor(offset / stride)))
            expect(varied[offset]).toBe(original[offset]);
        }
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
