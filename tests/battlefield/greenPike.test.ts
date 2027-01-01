import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Mesh, NullEngine, Scene, Vector3, VertexBuffer, type Node } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { applyWarriorAppearance } from '../../src/battlefield/warriorAppearance.js';
import { loadWarriorContainer, WarriorRig } from '../../src/battlefield/warriorRig.js';

const importedWarriors = [
  {
    asset: 'green-pike',
    weapon: 'Spear',
    faction: 'reed',
    entity: 'reed-wall-2',
    binaryBudgetMiB: 6,
  },
  { asset: 'green-axe', weapon: 'Axe', faction: 'reed', entity: 'reed-wall-2', binaryBudgetMiB: 7 },
  { asset: 'green-bow', weapon: 'Bow', faction: 'reed', entity: 'reed-wall-2', binaryBudgetMiB: 7 },
  {
    asset: 'green-sword',
    weapon: 'Sword',
    faction: 'reed',
    entity: 'reed-wall-2',
    binaryBudgetMiB: 7,
  },
  {
    asset: 'red-pike',
    weapon: 'Spear',
    faction: 'hill',
    entity: 'hill-wall-3',
    binaryBudgetMiB: 7,
  },
  { asset: 'red-axe', weapon: 'Axe', faction: 'hill', entity: 'hill-wall-3', binaryBudgetMiB: 7 },
  { asset: 'red-bow', weapon: 'Bow', faction: 'hill', entity: 'hill-wall-3', binaryBudgetMiB: 7 },
  {
    asset: 'red-sword',
    weapon: 'Sword',
    faction: 'hill',
    entity: 'hill-wall-3',
    binaryBudgetMiB: 7,
  },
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

function rigidVertices(
  meshes: readonly Mesh[],
  prefix: string,
  joint: string,
  otherJoint?: string,
): RigidVertex[] {
  const vertices: RigidVertex[] = [];
  for (const mesh of meshes) {
    const boneFor = (name: string) =>
      mesh.skeleton?.bones.find((bone) => bone.getTransformNode()?.name === prefix + name);
    const hand = boneFor(joint);
    const alternate = otherJoint === undefined ? undefined : boneFor(otherJoint);
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
    const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
    if (!hand || (otherJoint && !alternate) || !positions || !indices || !weights) {
      throw new Error(`${mesh.name} needs positions and skin weights for ${joint}`);
    }
    const handIndex = hand.getIndex();
    const alternateIndex = alternate?.getIndex();
    const inverseBind = hand.getAbsoluteInverseBindMatrix();
    const extraWeights = mesh.getVerticesData(VertexBuffer.MatricesWeightsExtraKind);
    expect(indices).toHaveLength(mesh.getTotalVertices() * 4);
    expect(weights).toHaveLength(indices.length);
    expect(extraWeights?.some((weight) => weight !== 0) ?? false).toBe(false);
    let rigid = true;
    for (let offset = 0, influence = 0; offset < positions.length; offset += 3, influence += 4) {
      let handWeight = 0;
      let alternateWeight = 0;
      for (let lane = influence; lane < influence + 4; lane += 1) {
        if (indices[lane] === handIndex) handWeight += weights[lane];
        else if (indices[lane] === alternateIndex) alternateWeight += weights[lane];
        else if (weights[lane] !== 0) rigid = false;
      }
      if (Math.abs(alternateWeight - 1) < 1e-6 && handWeight === 0) continue;
      if (Math.abs(handWeight - 1) > 1e-6) rigid = false;
      const local = Vector3.TransformCoordinates(Vector3.FromArray(positions, offset), inverseBind);
      vertices.push({ mesh, offset, local });
    }
    const allowed = otherJoint ? joint + ' or ' + otherJoint : joint;
    expect(rigid, `${mesh.name} uses rigid weights for ${allowed}`).toBe(true);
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

function measureSword(vertices: readonly RigidVertex[]): RigidVertex {
  const tip = farthestVertex(vertices, Vector3.Zero());
  const pommel = farthestVertex(vertices, tip.local);
  const length = Vector3.Distance(tip.local, pommel.local);
  expect(length, 'full sword length').toBeCloseTo(0.96, 1);
  expect(tip.local.length(), 'distance from the grip to the point').toBeGreaterThan(0.7);
  const axis = tip.local.subtract(pommel.local).scale(1 / length);
  const blade = vertices
    .map(({ local }) => local.subtract(pommel.local))
    .map((offset) => ({
      along: Vector3.Dot(offset, axis),
      across: Vector3.Cross(offset, axis).length(),
    }))
    .filter(({ along }) => along > 0.25);
  expect(blade.length).toBeGreaterThan(20);
  expect(Math.max(...blade.map(({ across }) => across)), 'straight blade profile').toBeLessThan(
    0.075,
  );
  return tip;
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

function checkBowPose(
  rig: WarriorRig,
  jointPosition: (name: string) => Vector3,
  bowParts: readonly Mesh[],
  prefix: string,
): void {
  const limbs = rigidVertices(bowParts, prefix, 'Hand.L', 'BowNock');
  const stringCenter = rigidVertices(bowParts, prefix, 'BowNock', 'Hand.L');
  expect(limbs.length, 'the limbs and string tips follow the bow hand').toBeGreaterThan(0);
  expect(stringCenter.length, 'the center of the string follows the nock').toBeGreaterThan(0);
  const firstTip = farthestVertex(limbs, Vector3.Zero());
  const secondTip = farthestVertex(limbs, firstTip.local);
  expect(Math.abs(Vector3.Distance(firstTip.local, secondTip.local) - 1.915)).toBeLessThan(0.04);

  // Rings on the cord share faces with the nock. Both outside rings must
  // meet the carved wood, even if the nock itself animates correctly.
  const cord = new Set(stringCenter.map(({ offset }) => offset / 3));
  const indices = bowParts[0].getIndices()!;
  const ends = new Set<number>();
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [indices[i], indices[i + 1], indices[i + 2]];
    if (triangle.some((index) => cord.has(index)))
      for (const index of triangle) if (!cord.has(index)) ends.add(index);
  }
  const wood = limbs.filter(({ offset }) => !ends.has(offset / 3));
  const anchors = limbs.filter(({ offset }) => ends.has(offset / 3));
  for (const direction of [-1, 1]) {
    const points = anchors.filter(({ local }) => local.y * direction > 0.8);
    expect(points.length).toBeGreaterThan(0);
    for (const { local } of points)
      expect(Math.min(...wood.map((vertex) => Vector3.Distance(local, vertex.local)))).toBeLessThan(
        0.028,
      );
  }

  const handAndNock = () => Vector3.Distance(jointPosition('Hand.L'), jointPosition('BowNock'));
  rig.apply('Idle', 0.3, 1, undefined, false, true);
  const carriedLength = handAndNock();
  expect(jointPosition('Hand.L').y, 'the relaxed bow hand stays below the shoulder').toBeLessThan(
    jointPosition('UpperArm.L').y,
  );
  expect(
    Math.min(skinnedPoint(firstTip).y, skinnedPoint(secondTip).y),
    'the carried bow clears the ground',
  ).toBeGreaterThan(0.02);
  const carriedNockVertex = skinnedPoint(stringCenter[0]);

  rig.apply('Bow', 0.55, 1, undefined, false, true);
  const drawHand = jointPosition('Hand.R');
  const nock = jointPosition('BowNock');
  expect(Vector3.Distance(nock, drawHand), 'nock at the drawing hand').toBeLessThan(0.1);
  expect(
    Vector3.Distance(jointPosition('Head'), drawHand),
    'drawing hand near the cheek',
  ).toBeLessThan(0.27);
  expect(jointPosition('Hand.L').z - drawHand.z, 'bow arm reaches forward').toBeGreaterThan(0.35);
  expect(handAndNock() - carriedLength, 'string extension under draw').toBeGreaterThan(0.2);
  const drawnNockVertex = skinnedPoint(stringCenter[0]);
  expect(Vector3.Distance(drawnNockVertex, nock), 'skinned string at the nock').toBeLessThan(0.025);
  expect(Vector3.Distance(drawnNockVertex, carriedNockVertex)).toBeGreaterThan(0.2);
  expect(Vector3.Distance(skinnedPoint(firstTip), skinnedPoint(secondTip))).toBeCloseTo(
    Vector3.Distance(firstTip.local, secondTip.local),
    4,
  );

  rig.apply('Bow', 0.78, 1, undefined, false, true);
  expect(handAndNock(), 'string snaps back before the bow lowers').toBeCloseTo(carriedLength, 2);
  expect(Vector3.Distance(jointPosition('BowNock'), jointPosition('Hand.R'))).toBeGreaterThan(0.16);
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

// A seam can be welded correctly while part of the weapon or rim is still
// bound to the tunic. Look for individual edges pulled out as the arm rises.
function checkEdgeStretch(body: Mesh, pose: string) {
  body.skeleton!.prepare(true);
  const rest = body.getVerticesData(VertexBuffer.PositionKind)!;
  const posed = body.getPositionData(true)!;
  const indices = body.getIndices()!;
  let extension = 0;
  for (let i = 0; i < indices.length; i++) {
    const a = 3 * indices[i];
    const b = 3 * indices[i % 3 === 2 ? i - 2 : i + 1];
    const span = (p: ArrayLike<number>) =>
      Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]);
    extension = Math.max(extension, span(posed) - span(rest));
  }
  expect(extension, `maximum edge stretch in ${pose}, metres`).toBeLessThan(0.08);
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
  ({ asset, weapon, faction, entity, binaryBudgetMiB }) => {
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

    it('keeps the common warrior rig and moves its equipment through an attack', async () => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      try {
        const referenceJoints = [
          'BowNock',
          'Chest',
          'Foot.L',
          'Foot.R',
          'Hand.L',
          'Hand.R',
          'Head',
          'Hips',
          'LowerArm.L',
          'LowerArm.R',
          'LowerLeg.L',
          'LowerLeg.R',
          'Neck',
          'Root',
          'Shoulder.L',
          'Shoulder.R',
          'Spine',
          'UpperArm.L',
          'UpperArm.R',
          'UpperLeg.L',
          'UpperLeg.R',
        ];
        const referenceClips = [
          'Block',
          'Bow',
          'Fall',
          'Guard',
          'GuardMarch',
          'GuardMelee',
          'GuardThrust',
          'Hit',
          'Idle',
          'March',
          'Melee',
          'Thrust',
        ];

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
          const supportParts = skinnedMeshes(weapon === 'Bow' ? 'Quiver' : 'Shield');
          expect(Math.abs(bindHeight(bodyParts) - 1.94)).toBeLessThanOrEqual(0.06);
          skinnedMeshes('LeaderCloak');
          if (weapon === 'Bow') {
            const quiver = rigidVertices(supportParts, prefix, 'Chest');
            expect(
              Math.max(...quiver.map(({ local }) => local.y)),
              'fletching below the cap',
            ).toBeLessThan(0.39);
            rigidVertices(skinnedMeshes('StowedShield'), prefix, 'Chest');
            rigidVertices(skinnedMeshes('StowedSword'), prefix, 'Hips');
            rigidVertices(skinnedMeshes('Shield'), prefix, 'Hand.L');
            rigidVertices(skinnedMeshes('Sword'), prefix, 'Hand.R');
          } else {
            expect(Math.abs(bindHeight(supportParts) - 0.9)).toBeLessThanOrEqual(0.025);
            rigidVertices(supportParts, prefix, 'Hand.L');
          }
          const [body] = bodyParts;
          const original = body.geometry;
          const equipment = [...weaponParts, ...supportParts];
          const gearGeometries = equipment.map((mesh) => mesh.geometry);
          applyWarriorAppearance(
            container,
            meshes,
            entity,
            weapon === 'Bow' ? 'archer' : weapon === 'Axe' ? 'axe' : 'infantry',
          );
          expect(body.geometry).not.toBe(original);
          for (const [index, mesh] of equipment.entries())
            expect(mesh.geometry).toBe(gearGeometries[index]);
          const colors = body.getVerticesData(VertexBuffer.ColorKind)!;
          if (faction === 'hill') {
            // Hill's third profile cools the chestnut base, darkening red and lifting blue.
            expect(colors.some((value) => value < 0.7)).toBe(true);
            expect(colors.some((value) => value > 1)).toBe(true);
          } else expect(colors.some((value) => value < 0.5)).toBe(true);
          expect(original?.isVerticesDataPresent(VertexBuffer.ColorKind)).toBe(false);
          checkGrip(body, weaponParts[0]);
          if (weapon === 'Spear' || asset === 'red-sword') checkGrip(body, supportParts[0]);

          const rig = new WarriorRig(instance.animationGroups, prefix);
          const jointPosition = (name: string) => {
            const joint = scene.getTransformNodeByName(prefix + name);
            if (!joint) throw new Error(`Missing ${name}`);
            return joint.computeWorldMatrix(true).getTranslation();
          };
          const sample = (clip: string, progress: number) =>
            rig.apply(clip, progress, 1, undefined, false, weapon === 'Bow');
          const departure = (joints: readonly string[]) => {
            sample('Idle', 0);
            const idle = joints.map(jointPosition);
            return Math.max(
              ...[0, 0.25, 0.5, 0.75].map((progress) => {
                sample('March', progress);
                return Math.max(
                  ...joints.map((name, i) => Vector3.Distance(jointPosition(name), idle[i])),
                );
              }),
            );
          };
          expect(departure(['Hand.L', 'Hand.R'])).toBeGreaterThan(0.025);
          expect(departure(['Foot.L', 'Foot.R'])).toBeGreaterThan(0.08);

          if (weapon === 'Bow') {
            checkBowPose(rig, jointPosition, weaponParts, prefix);
            if (faction === 'hill') {
              // A rigid stave can still leave pieces of the original bow on the
              // sleeve. Check the body while the arms are in their farthest poses.
              sample('Bow', 0.55);
              checkEdgeStretch(body, 'bow draw');
              sample('Bow', 0.78);
              checkEdgeStretch(body, 'bow release');
            }
            return;
          }
          const bladeVertices = rigidVertices(weaponParts, prefix, 'Hand.R');
          const measure =
            weapon === 'Spear' ? measureSpear : weapon === 'Axe' ? measureAxe : measureSword;
          const tip = measure(bladeVertices);
          if (faction === 'hill') {
            if (weapon === 'Sword') {
              const shieldVertices = rigidVertices(supportParts, prefix, 'Hand.L');
              const rim = farthestVertex(shieldVertices, Vector3.Zero());
              const opposite = farthestVertex(shieldVertices, rim.local);
              rig.apply('Block', 0);
              // The upper rim can sit on the shoulder's rotation axis.
              // Measure the shield center across two opposing rim points.
              const center = () => Vector3.Center(skinnedPoint(rim), skinnedPoint(opposite));
              const before = center();
              rig.apply('Block', 0.27);
              const braced = skinnedPoint(rim);
              const grip = jointPosition('Hand.L');
              expect(
                Vector3.Distance(before, center()),
                'shield center moves into the block',
              ).toBeGreaterThan(0.04);
              expect(
                Vector3.Distance(braced, grip),
                'rim stays fixed relative to the grip',
              ).toBeCloseTo(rim.local.length(), 4);
              expect(
                Vector3.Distance(braced, skinnedPoint(opposite)),
                'shield stays rigid',
              ).toBeCloseTo(Vector3.Distance(rim.local, opposite.local), 4);
            } else rig.apply('Block', 0.27);
            checkEdgeStretch(body, 'Block');
          }
          rig.apply('Guard', 0);
          checkGuardStance(body, prefix);
          if (weapon === 'Spear') {
            const guarded = skinnedPoint(tip);
            rig.apply('GuardThrust', 0.65);
            expect(skinnedPoint(tip).z - guarded.z).toBeGreaterThan(0.1);
          } else {
            const butt = farthestVertex(bladeVertices, tip.local);
            const length = Vector3.Distance(tip.local, butt.local);
            for (const clip of ['Melee', 'GuardMelee']) {
              rig.apply(clip, 0.32);
              if (faction === 'hill') checkEdgeStretch(body, clip + ' windup');
              const raised = skinnedPoint(tip);
              rig.apply(clip, 0.65);
              if (faction === 'hill') checkEdgeStretch(body, clip + ' contact');
              const strike = skinnedPoint(tip);
              expect(
                Vector3.Distance(strike, raised),
                `${clip} completes the ${weapon.toLowerCase()} swing`,
              ).toBeGreaterThan(0.2);
              expect(strike.z, `${clip} brings the weapon forward`).toBeGreaterThan(0.2);
              expect(Vector3.Distance(strike, skinnedPoint(butt))).toBeCloseTo(length, 4);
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

it.each(['green-bow', 'green-bow-low', 'red-bow', 'red-bow-low'])(
  '%s holds the sword across the fist throughout melee poses',
  async (asset) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const source = new URL(`../../public/assets/${asset}.glb`, import.meta.url);
      const container = await loadWarriorContainer(await readFile(source), scene);
      const prefix = asset + '-';
      const instance = container.instantiateModelsToScene((name) => prefix + name, false);
      const meshParts = (name: string) =>
        instance.rootNodes
          .flatMap((node) => [node, ...node.getDescendants(false)])
          .filter((node): node is Mesh => node instanceof Mesh && node.getTotalVertices() > 0)
          .filter((mesh) => belongsTo(mesh, name, prefix));
      const sword = rigidVertices(meshParts('Sword'), prefix, 'Hand.R');
      const tip = farthestVertex(sword, Vector3.Zero());
      const pommel = farthestVertex(sword, tip.local);
      const axis = tip.local.subtract(pommel.local).normalize();
      const joint = (name: string) =>
        scene.getTransformNodeByName(prefix + name)!.computeWorldMatrix(true);
      const hand = joint('Hand.R');
      const towardElbow = joint('LowerArm.R').getTranslation().subtract(hand.getTranslation());
      expect(
        Vector3.Dot(axis, towardElbow.normalize()),
        'blade crosses away from the forearm',
      ).toBeLessThan(-0.15);
      expect(Vector3.Distance(tip.local, pommel.local), 'overall sword length').toBeCloseTo(
        0.96,
        2,
      );

      const grip = pommel.local.add(axis.scale(0.075));
      const palmRadius = 0.052;
      const bodies = meshParts('Body');
      const palm = bodies.flatMap((mesh) => {
        const bone = mesh.skeleton!.bones.find(
          (bone) => bone.getTransformNode()?.name === prefix + 'Hand.R',
        )!;
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
        const samples: RigidVertex[] = [];
        for (let i = 0; i < mesh.getTotalVertices(); i++) {
          if (joints[4 * i] !== bone.getIndex() || weights[4 * i] < 0.999) continue;
          const local = Vector3.TransformCoordinates(
            Vector3.FromArray(positions, 3 * i),
            bone.getAbsoluteInverseBindMatrix(),
          );
          if (Vector3.Distance(local, grip) < palmRadius)
            samples.push({ mesh, offset: 3 * i, local });
        }
        return samples;
      });
      for (const side of [-1, 1]) {
        expect(
          palm.some(({ local }) => side * (local.x - grip.x) > 0.015),
          'hand geometry wraps around opposite sides of the hilt',
        ).toBe(true);
      }
      const rig = new WarriorRig(instance.animationGroups, prefix);
      for (const [clip, phase] of [
        ['Idle', 0],
        ['Idle', 0.5],
        ['March', 0.25],
        ['Guard', 0],
        ['Guard', 0.5],
        ['Block', 0.27],
        ['Melee', 0.65],
        ['GuardMelee', 0.65],
      ] as const) {
        rig.apply(clip, phase);
        const posedPommel = skinnedPoint(pommel);
        const posedTip = skinnedPoint(tip);
        const posedAxis = posedTip.subtract(posedPommel).normalize();
        const posedGrip = posedPommel.add(posedAxis.scale(0.075));
        if (clip === 'Idle' || clip === 'Guard') {
          // The shield is rigid on Hand.L, with a plane along local XY.
          const toShield = joint('Hand.L').clone().invert();
          const guard = Vector3.TransformCoordinates(
            posedGrip.add(posedAxis.scale(0.075)),
            toShield,
          );
          const blade = Vector3.TransformCoordinates(posedTip, toShield);
          for (const depth of [0.0965, 0.105]) {
            const crossing = (depth - guard.z) / (blade.z - guard.z);
            if (crossing < 0 || crossing > 1 || !Number.isFinite(crossing)) continue;
            const point = Vector3.Lerp(guard, blade, crossing);
            expect(
              Math.hypot(point.x, point.y),
              `${clip} keeps the blade clear of the 0.45 m shield and blade width`,
            ).toBeGreaterThan(0.49);
          }
        }
        if (clip === 'Melee' || clip === 'GuardMelee') {
          expect(posedTip.z, `${clip} brings the blade forward at contact`).toBeGreaterThan(0.2);
          expect(posedTip.y, `${clip} keeps the blade off the ground at contact`).toBeGreaterThan(
            0.4,
          );
          expect(
            Math.abs(posedTip.x - joint('Hand.R').getTranslation().x),
            `${clip} brings the blade in front of the sword hand at contact`,
          ).toBeLessThan(0.2);
        }
        const posedBodies = new Map(
          bodies.map((mesh) => {
            mesh.skeleton!.prepare(true);
            return [mesh, mesh.getPositionData(true)!];
          }),
        );
        expect(
          Math.max(
            ...palm.map(({ mesh, offset }) =>
              Vector3.Distance(
                Vector3.TransformCoordinates(
                  Vector3.FromArray(posedBodies.get(mesh)!, offset),
                  mesh.computeWorldMatrix(true),
                ),
                posedGrip,
              ),
            ),
          ),
          `${clip} keeps the hilt in the palm`,
        ).toBeLessThan(palmRadius + 0.001);
      }
      instance.dispose();
      container.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);
