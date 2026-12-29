import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene, Vector3, VertexBuffer, type Node } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { applyWarriorAppearance } from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const asset = new URL('../../public/assets/green-pike.glb', import.meta.url);
const prefix = 'green-pike-';

function belongsTo(mesh: Mesh, name: string): boolean {
  for (let node: Node | null = mesh; node; node = node.parent) {
    if (node.name === prefix + name) return true;
  }
  return false;
}

function bindHeight(meshes: readonly Mesh[]): number {
  const boxes = meshes.map((mesh) => {
    mesh.computeWorldMatrix(true);
    return mesh.getBoundingInfo().boundingBox;
  });
  return (
    Math.max(...boxes.map(({ maximumWorld }) => maximumWorld.y)) -
    Math.min(...boxes.map(({ minimumWorld }) => minimumWorld.y))
  );
}

function measureSpear(meshes: readonly Mesh[]) {
  let tip: { mesh: Mesh; offset: number; local: Vector3 } | undefined;
  let butt: Vector3 | undefined;
  for (const mesh of meshes) {
    const hand = mesh.skeleton?.bones.find(
      (bone) => bone.getTransformNode()?.name === prefix + 'Hand.R',
    );
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
    const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
    if (!hand || !positions || !indices || !weights) {
      throw new Error(`${mesh.name} needs positions and skin weights for Hand.R`);
    }
    const handIndex = hand.getIndex();
    const inverseBind = hand.getAbsoluteInverseBindMatrix();
    const extraWeights = mesh.getVerticesData(VertexBuffer.MatricesWeightsExtraKind);
    expect(indices).toHaveLength(mesh.getTotalVertices() * 4);
    expect(weights).toHaveLength(indices.length);
    expect(extraWeights?.some((weight) => weight !== 0) ?? false).toBe(false);
    let rigid = true;
    for (let offset = 0, influence = 0; offset < positions.length; offset += 3, influence += 4) {
      let handWeight = 0;
      for (let lane = influence; lane < influence + 4; lane += 1) {
        if (indices[lane] === handIndex) handWeight += weights[lane];
        else if (weights[lane] !== 0) rigid = false;
      }
      if (Math.abs(handWeight - 1) > 1e-6) rigid = false;
      const local = Vector3.TransformCoordinates(Vector3.FromArray(positions, offset), inverseBind);
      if (!tip || local.y > tip.local.y) tip = { mesh, offset, local };
      if (!butt || local.y < butt.y) butt = local;
    }
    expect(rigid, `${mesh.name} is weighted entirely to Hand.R`).toBe(true);
  }
  if (!tip || !butt) throw new Error('Spear needs bind-pose endpoints');
  expect(tip.local.y).toBeGreaterThanOrEqual(0.8);
  expect(Math.abs(tip.local.y - butt.y - 2.2)).toBeLessThan(0.04);
  expect(Math.hypot(tip.local.x - butt.x, tip.local.z - butt.z)).toBeLessThan(0.08);
  return tip;
}

// UV and normal pairs identify vertices duplicated at the cuts in the source.
function checkGrip(body: Mesh, equipment: Mesh) {
  function attributes(mesh: Mesh) {
    const uv = mesh.getVerticesData(VertexBuffer.UVKind)!;
    const normal = mesh.getVerticesData(VertexBuffer.NormalKind)!;
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
    const bones = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
    const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
    const vertices = new Map<string, string>();
    for (let i = 0; i < mesh.getTotalVertices(); i++) {
      const key = [uv[i * 2], uv[i * 2 + 1], ...normal.slice(3 * i, 3 * i + 3)].join(',');
      vertices.set(
        key,
        [
          ...positions.slice(3 * i, 3 * i + 3),
          ...bones.slice(4 * i, 4 * i + 4),
          ...weights.slice(4 * i, 4 * i + 4),
        ].join(','),
      );
    }
    return vertices;
  }
  const skin = attributes(body);
  let shared = 0;
  for (const [key, binding] of attributes(equipment)) {
    if (!skin.has(key)) continue;
    expect(skin.get(key), equipment.name + ' grip bind position and weights').toBe(binding);
    shared++;
  }
  expect(shared).toBeGreaterThan(10);
}

describe('green pike spearman asset', () => {
  it('passes glTF validation and fits the binary budget', async () => {
    const bytes = await readFile(asset);
    const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
      validateBytes(
        bytes: Uint8Array,
        options: { maxIssues: number },
      ): Promise<{
        issues: { numErrors: number; messages: { severity: number; message: string }[] };
      }>;
    };
    expect(bytes.byteLength).toBeLessThan(6 * 1024 * 1024);
    const { issues } = await validateBytes(new Uint8Array(bytes), { maxIssues: 0 });
    const errors = issues.messages.filter(({ severity }) => severity === 0);
    expect(issues.numErrors, JSON.stringify(errors)).toBe(0);
  });

  it('keeps the common warrior rig and moves the skinned spear through the strike', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const stock = await loadWarriorContainer(
        await readFile(new URL('../../public/assets/warrior-reed-high.glb', import.meta.url)),
        scene,
      );
      const referenceJoints = stock.skeletons[0].bones.map(({ name }) => name).sort();
      const referenceClips = stock.animationGroups.map(({ name }) => name).sort();
      stock.dispose();

      const container = await loadWarriorContainer(await readFile(asset), scene);
      const instance = container.instantiateModelsToScene((name) => prefix + name, false);
      try {
        expect(container.animationGroups.map(({ name }) => name).sort()).toEqual(referenceClips);
        expect(instance.skeletons).not.toHaveLength(0);
        for (const skeleton of container.skeletons) {
          expect(skeleton.bones.map(({ name }) => name).sort()).toEqual(referenceJoints);
        }
        const meshes = instance.rootNodes
          .flatMap((node) => [node, ...node.getDescendants(false)])
          .filter((node): node is Mesh => node instanceof Mesh && node.getTotalVertices() > 0);
        const triangles = meshes.reduce(
          (count, mesh) => count + (mesh.getTotalIndices() || mesh.getTotalVertices()) / 3,
          0,
        );
        expect(triangles).toBeLessThan(60_000);
        const skinnedMeshes = (name: string) => {
          const parts = meshes.filter((mesh) => belongsTo(mesh, name));
          expect(parts.length, `${name} mesh count`).toBeGreaterThan(0);
          for (const mesh of parts) {
            expect(mesh.getTotalIndices(), `${mesh.name} index count`).toBeGreaterThan(0);
            expect(instance.skeletons, `${mesh.name} uses the instance skin`).toContain(
              mesh.skeleton,
            );
            expect(mesh.isVerticesDataPresent(VertexBuffer.MatricesIndicesKind)).toBe(true);
            expect(mesh.isVerticesDataPresent(VertexBuffer.MatricesWeightsKind)).toBe(true);
          }
          return parts;
        };
        expect(Math.abs(bindHeight(skinnedMeshes('Body')) - 1.94)).toBeLessThanOrEqual(0.06);
        expect(Math.abs(bindHeight(skinnedMeshes('Shield')) - 0.9)).toBeLessThanOrEqual(0.025);
        skinnedMeshes('LeaderCloak');
        const tip = measureSpear(skinnedMeshes('Spear'));

        const body = skinnedMeshes('Body')[0];
        const spear = skinnedMeshes('Spear')[0];
        const original = body.geometry;
        const weapon = spear.geometry;
        applyWarriorAppearance(container, meshes, 'reed-wall-2');
        expect(body.geometry).not.toBe(original);
        expect(spear.geometry).toBe(weapon);
        const colors = body.getVerticesData(VertexBuffer.ColorKind)!;
        expect(colors.some((value) => value < 0.5)).toBe(true);
        expect(original?.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(false);
        checkGrip(body, spear);
        checkGrip(body, skinnedMeshes('Shield')[0]);

        const rig = new WarriorRig(instance.animationGroups, prefix);
        const jointPosition = (name: string) => {
          const joint = scene.getTransformNodeByName(prefix + name);
          if (!joint) throw new Error(`Missing ${name}`);
          return joint.computeWorldMatrix(true).getTranslation();
        };
        const departure = (joints: readonly string[]) => {
          rig.apply('Idle', 0);
          const idle = joints.map(jointPosition);
          return Math.max(
            ...[0, 0.25, 0.5, 0.75].map((progress) => {
              rig.apply('March', progress);
              return Math.max(
                ...joints.map((name, i) => Vector3.Distance(jointPosition(name), idle[i])),
              );
            }),
          );
        };
        expect(departure(['Hand.L', 'Hand.R'])).toBeGreaterThan(0.025);
        expect(departure(['Foot.L', 'Foot.R'])).toBeGreaterThan(0.08);

        const tipPosition = () => {
          tip.mesh.skeleton!.prepare(true);
          const positions = tip.mesh.getPositionData(true);
          if (!positions) throw new Error('Missing skinned spear positions');
          return Vector3.TransformCoordinates(
            Vector3.FromArray(positions, tip.offset),
            tip.mesh.computeWorldMatrix(true),
          );
        };
        rig.apply('Guard', 0);
        const guarded = tipPosition();
        const rest = body.getVerticesData(VertexBuffer.PositionKind)!;
        const braced = body.getPositionData(true)!;
        for (const side of [-1, 1]) {
          const sole = [];
          for (let i = 0; i < rest.length; i += 3) {
            if (Math.sign(rest[i]) === side && rest[i + 1] < 0.04) sole.push(braced[i + 1] - 0.058); // BattlefieldScene's guard crouch.
          }
          expect(Math.abs(Math.min(...sole))).toBeLessThan(0.01);
          expect(Math.max(...sole)).toBeLessThan(0.055);
        }
        rig.apply('GuardThrust', 0.65);
        expect(tipPosition().z - guarded.z).toBeGreaterThan(0.1);
      } finally {
        instance.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
