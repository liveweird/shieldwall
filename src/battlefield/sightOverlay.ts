import { Color3, Material, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { FactionObservation, PositionMeters } from '../../packages/contracts/src/index.js';

export interface SightOverlayEstimate {
  readonly spacingMeters: number;
  readonly visibleSamples: readonly PositionMeters[];
}

export interface SightOverlayTelemetry {
  readonly meshes: number;
  readonly samples: number;
}

function terrainIdentity(terrain: FactionObservation['terrain']): string {
  if (!terrain) return 'flat';
  let hash = 2_166_136_261;
  const fold = (value: number) => {
    hash ^= value | 0;
    hash = Math.imul(hash, 16_777_619);
  };
  const foldText = (value: string | undefined) => {
    if (!value) return;
    for (let index = 0; index < value.length; index += 1) fold(value.charCodeAt(index));
  };
  for (const height of terrain.heightsMeters) fold(Math.round(height * 1_000));
  for (const cell of terrain.cells) {
    foldText(cell.surface);
    foldText(cell.vegetation);
    fold(Math.round((cell.waterSurfaceMeters ?? -1) * 1_000));
    fold(Math.round((cell.waterCurrentMetersPerSecond?.x ?? 0) * 1_000));
    fold(Math.round((cell.waterCurrentMetersPerSecond?.z ?? 0) * 1_000));
  }
  return `${terrain.cellsX}:${terrain.cellsZ}:${hash >>> 0}`;
}

export function observedSightGeometryKey(
  observation: Pick<FactionObservation, 'arenaBoundsMeters' | 'terrain' | 'obstacles'> | null,
): string {
  if (!observation) return '';
  const bounds = observation.arenaBoundsMeters;
  const terrain = observation.terrain;
  const obstacles = [...(observation.obstacles ?? [])]
    .sort((left, right) => left.obstacleId.localeCompare(right.obstacleId))
    .map(({ obstacleId, boundsMeters, heightMeters, baseElevationMeters }) =>
      [
        obstacleId,
        boundsMeters.minX,
        boundsMeters.maxX,
        boundsMeters.minZ,
        boundsMeters.maxZ,
        heightMeters,
        baseElevationMeters ?? 0,
      ].join(':'),
    )
    .join('|');
  return [
    bounds ? `${bounds.minX}:${bounds.maxX}:${bounds.minZ}:${bounds.maxZ}` : 'no-bounds',
    terrainIdentity(terrain),
    obstacles,
  ].join('/');
}

/** A single observation-derived dotted mesh with no gameplay or shadow participation. */
export class SightOverlay {
  private readonly material: StandardMaterial;
  private mesh?: Mesh;

  constructor(private readonly scene: Scene) {
    this.material = new StandardMaterial('estimated-sight-material', scene);
    this.material.diffuseColor = new Color3(0.14, 0.66, 0.58);
    this.material.emissiveColor = new Color3(0.08, 0.38, 0.34);
    this.material.alpha = 0.34;
    this.material.disableLighting = true;
    this.material.backFaceCulling = false;
    this.material.transparencyMode = Material.MATERIAL_ALPHABLEND;
    this.material.zOffset = -2;
  }

  update(estimate?: SightOverlayEstimate): SightOverlayTelemetry {
    this.mesh?.dispose(false, false);
    this.mesh = undefined;
    if (!estimate || estimate.visibleSamples.length === 0) return { meshes: 0, samples: 0 };

    const radius = Math.max(0.055, Math.min(0.16, estimate.spacingMeters * 0.18));
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (const [index, sample] of estimate.visibleSamples.entries()) {
      const vertex = index * 4;
      const y = sample.y + 0.055;
      positions.push(
        sample.x - radius,
        y,
        sample.z,
        sample.x,
        y,
        sample.z + radius,
        sample.x + radius,
        y,
        sample.z,
        sample.x,
        y,
        sample.z - radius,
      );
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
    }
    const mesh = new Mesh('estimated-sight-grid', this.scene);
    const geometry = new VertexData();
    geometry.positions = positions;
    geometry.normals = normals;
    geometry.indices = indices;
    geometry.applyToMesh(mesh, false);
    mesh.material = this.material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.mesh = mesh;
    return { meshes: 1, samples: estimate.visibleSamples.length };
  }

  dispose(): void {
    this.mesh?.dispose(false, false);
    this.mesh = undefined;
    this.material.dispose();
  }
}
