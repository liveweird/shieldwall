import { Material, Mesh, StandardMaterial, VertexBuffer, type Scene } from '@babylonjs/core';
import type { OwnBloodMark } from '../../packages/contracts/src/index.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  MARK_LIFETIME_TICKS,
  MAX_MARKS_PER_FACTION,
} from '../../packages/simulation/src/woundTrails.js';

const OUTLINE = [
  [-0.98, 0.07],
  [-0.61, 0.63],
  [0.02, 0.84],
  [0.65, 0.55],
  [1.01, -0.02],
  [0.58, -0.48],
  [-0.04, -0.73],
  [-0.7, -0.41],
] as const;
const CENTER = [0, 0] as const;
const VERTICES_PER_MARK = 1 + OUTLINE.length;
const INDICES_PER_MARK = OUTLINE.length * 3;
// Keep spots clear of the 8 mm art layer used for timber causeway boards.
const SURFACE_OFFSET_METERS = 0.012;
const TERRAIN_HEIGHT_TOLERANCE_METERS = 0.02;
const DRYING_TICKS = 180;
const FADING_TICKS = 120;

/** Replaces the visible spots with the current faction's complete authoritative snapshot. */
export class WoundTrailVisuals {
  private geometry?: {
    mesh: Mesh;
    positions: Float32Array;
    colors: Float32Array;
  };
  private marks?: readonly OwnBloodMark[];
  private battleTick?: number;
  private terrain?: TerrainModel;

  constructor(private readonly scene: Scene) {}

  update(marks: readonly OwnBloodMark[] | undefined, battleTick: number, terrain?: TerrainModel) {
    if (marks === this.marks && battleTick === this.battleTick && terrain === this.terrain) return;
    this.marks = marks;
    this.battleTick = battleTick;
    this.terrain = terrain;
    if (!marks?.length) {
      this.geometry?.mesh.setEnabled(false);
      return;
    }

    const { mesh, positions, colors } = (this.geometry ??= this.createGeometry());
    let count = 0;
    // The observation is ordered oldest first. Retain the newest spots if the input exceeds the budget.
    for (
      let index = Math.max(0, marks.length - MAX_MARKS_PER_FACTION);
      index < marks.length;
      index += 1
    ) {
      const { tick, intensity, positionMeters } = marks[index];
      const age = battleTick - tick;
      if (age < 0 || age >= MARK_LIFETIME_TICKS || intensity <= 0) continue;

      const { x, y, z } = positionMeters;
      const sample = terrain?.sample(positionMeters);
      const onTerrain =
        sample && Math.abs(y - sample.heightMeters) <= TERRAIN_HEIGHT_TOLERANCE_METERS;
      const size = 0.04 + 0.065 * intensity;
      const angle = x * 9.7 + z * 5.2 + tick * 0.13;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const freshness = Math.max(0, 1 - age / DRYING_TICKS);
      const fading = Math.min(1, (MARK_LIFETIME_TICKS - age) / FADING_TICKS);
      const alpha = (0.32 + intensity * 0.52) * fading;
      const firstVertex = count * VERTICES_PER_MARK;

      for (let vertex = 0; vertex < VERTICES_PER_MARK; vertex += 1) {
        const [u, v] = OUTLINE[vertex - 1] ?? CENTER;
        const dx = (u * cosine - v * sine) * size;
        const dz = (u * sine + v * cosine) * size;
        const point = { x: x + dx, z: z + dz };
        const cornerHeight = onTerrain ? terrain?.sample(point)?.heightMeters : undefined;
        const surfaceY =
          cornerHeight !== undefined && sample ? y + cornerHeight - sample.heightMeters : y;
        const positionOffset = (firstVertex + vertex) * 3;
        positions[positionOffset] = point.x;
        positions[positionOffset + 1] = surfaceY + SURFACE_OFFSET_METERS;
        positions[positionOffset + 2] = point.z;
        const colorOffset = (firstVertex + vertex) * 4;
        colors[colorOffset] = 0.12 + 0.13 * freshness;
        colors[colorOffset + 1] = 0.034 - 0.005 * freshness;
        colors[colorOffset + 2] = 0.024 - 0.005 * freshness;
        colors[colorOffset + 3] = vertex === 0 ? alpha : 0;
      }
      count += 1;
    }

    mesh.setEnabled(count > 0);
    if (count === 0) return;
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, false, false);
    mesh.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
    mesh.subMeshes[0].indexCount = count * INDICES_PER_MARK;
  }

  dispose() {
    this.geometry?.mesh.dispose(false, true);
    this.geometry = undefined;
    this.marks = undefined;
    this.battleTick = undefined;
    this.terrain = undefined;
  }

  private createGeometry() {
    const material = new StandardMaterial('wound-trail-marks-material', this.scene);
    material.disableLighting = true;
    material.emissiveColor.set(1, 1, 1);
    material.linkEmissiveWithDiffuse = true;
    material.transparencyMode = Material.MATERIAL_ALPHABLEND;
    material.backFaceCulling = false;

    const mesh = new Mesh('wound-trail-marks', this.scene);
    mesh.material = material;
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = false;
    // The pool moves across the entire arena. Do not recalculate its bounds for each observation.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;

    const vertexCount = MAX_MARKS_PER_FACTION * VERTICES_PER_MARK;
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 4);
    const indices = new Uint16Array(MAX_MARKS_PER_FACTION * INDICES_PER_MARK);
    for (let mark = 0; mark < MAX_MARKS_PER_FACTION; mark += 1) {
      const firstVertex = mark * VERTICES_PER_MARK;
      for (let edge = 0; edge < OUTLINE.length; edge += 1) {
        const offset = mark * INDICES_PER_MARK + edge * 3;
        indices[offset] = firstVertex;
        indices[offset + 1] = firstVertex + 1 + edge;
        indices[offset + 2] = firstVertex + 1 + ((edge + 1) % OUTLINE.length);
      }
    }
    mesh.setVerticesData(VertexBuffer.PositionKind, positions, true);
    mesh.setVerticesData(VertexBuffer.ColorKind, colors, true);
    mesh.setIndices(indices);
    return { mesh, positions, colors };
  }
}
