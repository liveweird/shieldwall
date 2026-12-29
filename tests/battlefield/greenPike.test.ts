import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene, Vector3, VertexBuffer, type Node } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { applyWarriorAppearance } from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const importedWarriors = [
  { asset: 'green-pike', weapon: 'Spear', binaryBudgetMiB: 6 },
  { asset: 'green-axe', weapon: 'Axe', binaryBudgetMiB: 7 },
] as const;

function belongsTo(mesh: Mesh, name: string, prefix: string): boolean {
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

interface RigidVertex {
  mesh: Mesh;
  offset: number;
  local: Vector3;
}

function rigidVertices(meshes: readonly Mesh[], prefix: string, joint: string): RigidVertex[] {
  const vertices: RigidVertex[] = [];
  for (const mesh of meshes) {
    const hand = mesh.skeleton?.bones.find(
      (bone) => bone.getTransformNode()?.name === prefix + joint,
    );
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
    const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
    if (!hand || !positions || !indices || !weights) {
      throw new Error(`${mesh.name} needs positions and skin weights for ${joint}`);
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
      vertices.push({ mesh, offset, local });
    }
    expect(rigid, `${mesh.name} is weighted entirely to ${joint}`).toBe(true);
  }
  return vertices;
}

function measureSpear(vertices: readonly RigidVertex[]): RigidVertex {
  let tip: RigidVertex | undefined;
  let butt: Vector3 | undefined;
  for (const vertex of vertices) {
    if (!tip || vertex.local.y > tip.local.y) tip = vertex;
    if (!butt || vertex.local.y < butt.y) butt = vertex.local;
  }
  if (!tip || !butt) throw new Error('Spear needs bind-pose endpoints');
  expect(tip.local.y).toBeGreaterThanOrEqual(0.8);
  expect(Math.abs(tip.local.y - butt.y - 2.2)).toBeLessThan(0.04);
  expect(Math.hypot(tip.local.x - butt.x, tip.local.z - butt.z)).toBeLessThan(0.08);
  return tip;
}

function farthestVertex(vertices: readonly RigidVertex[], point: Vector3): RigidVertex {
  return vertices.reduce((farthest, vertex) =>
    Vector3.DistanceSquared(vertex.local, point) > Vector3.DistanceSquared(farthest.local, point)
      ? vertex
      : farthest,
  );
}

function measureAxe(vertices: readonly RigidVertex[]): RigidVertex {
  const blade = farthestVertex(vertices, Vector3.Zero());
  const butt = farthestVertex(vertices, blade.local);
  // The distal cutting edge can add a few centimetres to the diagonal even
  // when the axial length is 0.75 m.
  expect(Math.abs(Vector3.Distance(blade.local, butt.local) - 0.75)).toBeLessThan(0.06);
  expect(blade.local.length()).toBeGreaterThan(0.4);
  return blade;
}

function skinnedPoint({ mesh, offset }: RigidVertex): Vector3 {
  mesh.skeleton!.prepare(true);
  const positions = mesh.getPositionData(true);
  if (!positions) throw new Error(`Missing skinned positions for ${mesh.name}`);
  return Vector3.TransformCoordinates(
    Vector3.FromArray(positions, offset),
    mesh.computeWorldMatrix(true),
  );
}

function checkGuardStance(body: Mesh, prefix: string): void {
  body.skeleton!.prepare(true);
  const rest = body.getVerticesData(VertexBuffer.PositionKind)!;
  const braced = body.getPositionData(true)!;
  const joints = body.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
  const weights = body.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
  const groundTolerance = 0.01;
  for (const side of [-1, 1]) {
    const sole = [];
    const foot = body
      .skeleton!.bones.find(
        (bone) => bone.getTransformNode()?.name === prefix + (side < 0 ? 'Foot.L' : 'Foot.R'),
      )!
      .getIndex();
    let planted = true;
    for (let i = 0; i < rest.length; i += 3) {
      // BattlefieldScene applies this crouch to the rendered Guard pose.
      if (Math.sign(rest[i]) === side && rest[i + 1] < 0.04) {
        sole.push(braced[i + 1] - 0.058);
        const first = (4 * i) / 3;
        if (joints[first] !== foot || weights[first] < 0.999) planted = false;
      }
    }
    expect(planted, 'The sole follows its own foot').toBe(true);
    expect(sole.length).toBeGreaterThan(0);
    expect(Math.abs(Math.min(...sole))).toBeLessThan(groundTolerance);
    expect(Math.max(...sole)).toBeLessThan(0.045 + groundTolerance);
  }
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

describe.each(importedWarriors)(
  '$asset imported warrior asset',
  ({ asset, weapon, binaryBudgetMiB }) => {
    const source = new URL(`../../public/assets/${asset}.glb`, import.meta.url);
    const prefix = asset + '-';
    it('passes glTF validation and fits the binary budget', async () => {
      const bytes = await readFile(source);
      const { validateBytes } = createRequire(import.meta.url)('gltf-validator') as {
        validateBytes(
          bytes: Uint8Array,
          options: { maxIssues: number },
        ): Promise<{
          issues: { numErrors: number; messages: { severity: number; message: string }[] };
        }>;
      };
      expect(bytes.byteLength).toBeLessThan(binaryBudgetMiB * 1024 * 1024);
      const { issues } = await validateBytes(new Uint8Array(bytes), { maxIssues: 0 });
      const errors = issues.messages.filter(({ severity }) => severity === 0);
      expect(issues.numErrors, JSON.stringify(errors)).toBe(0);
    });

    it('keeps the common warrior rig and moves its equipment through the strike', async () => {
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

        const container = await loadWarriorContainer(await readFile(source), scene);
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
            const parts = meshes.filter((mesh) => belongsTo(mesh, name, prefix));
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
          const bodyParts = skinnedMeshes('Body');
          const weaponParts = skinnedMeshes(weapon);
          const shieldParts = skinnedMeshes('Shield');
          expect(Math.abs(bindHeight(bodyParts) - 1.94)).toBeLessThanOrEqual(0.06);
          expect(Math.abs(bindHeight(shieldParts) - 0.9)).toBeLessThanOrEqual(0.025);
          skinnedMeshes('LeaderCloak');
          const bladeVertices = rigidVertices(weaponParts, prefix, 'Hand.R');
          const tip = weapon === 'Spear' ? measureSpear(bladeVertices) : measureAxe(bladeVertices);
          rigidVertices(shieldParts, prefix, 'Hand.L');
          const [body] = bodyParts;
          const original = body.geometry;
          const equipment = [...weaponParts, ...shieldParts];
          const gearGeometries = equipment.map((mesh) => mesh.geometry);
          applyWarriorAppearance(
            container,
            meshes,
            'reed-wall-2',
            weapon === 'Spear' ? 'infantry' : 'axe',
          );
          expect(body.geometry).not.toBe(original);
          for (const [index, mesh] of equipment.entries())
            expect(mesh.geometry).toBe(gearGeometries[index]);
          const colors = body.getVerticesData(VertexBuffer.ColorKind)!;
          expect(colors.some((value) => value < 0.5)).toBe(true);
          expect(original?.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(false);
          checkGrip(body, weaponParts[0]);
          if (weapon === 'Spear') checkGrip(body, shieldParts[0]);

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

          rig.apply('Guard', 0);
          checkGuardStance(body, prefix);
          if (weapon === 'Spear') {
            const guarded = skinnedPoint(tip);
            rig.apply('GuardThrust', 0.65);
            expect(skinnedPoint(tip).z - guarded.z).toBeGreaterThan(0.1);
          } else {
            for (const clip of ['Melee', 'GuardMelee']) {
              rig.apply(clip, 0.32);
              const raised = skinnedPoint(tip);
              rig.apply(clip, 0.65);
              const strike = skinnedPoint(tip);
              expect(
                Vector3.Distance(strike, raised),
                `${clip} completes the axe swing`,
              ).toBeGreaterThan(0.2);
              expect(strike.z, `${clip} brings the axe in front of the fighter`).toBeGreaterThan(
                0.2,
              );
            }
          }
        } finally {
          instance.dispose();
          container.dispose();
        }
      } finally {
        scene.dispose();
        engine.dispose();
      }
    });
  },
);
