import { Color3, Material, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { FactionObservation, PositionMeters } from '../../packages/contracts/src/index.js';

export interface SightOverlayEstimate {
  readonly kind?: 'sight';
  readonly spacingMeters: number;
  readonly visibleSamples: readonly PositionMeters[];
}

export interface HearingOverlayEstimate {
  readonly kind: 'hearing';
  readonly spacingMeters: number;
  readonly audibleSamples: readonly PositionMeters[];
}

export type EstimateOverlayInput = SightOverlayEstimate | HearingOverlayEstimate;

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
  private readonly sightMaterial: StandardMaterial;
  private readonly hearingMaterial: StandardMaterial;
  private mesh?: Mesh;

  constructor(private readonly scene: Scene) {
    this.sightMaterial = this.createMaterial(
      'estimated-sight-material',
      new Color3(0.21, 0.75, 0.69),
      new Color3(0.33, 0.89, 0.82),
      0.66,
    );
    this.hearingMaterial = this.createMaterial(
      'estimated-hearing-material',
      new Color3(0.54, 0.31, 0.78),
      new Color3(0.76, 0.5, 0.95),
      0.78,
    );
  }

  update(estimate?: EstimateOverlayInput): SightOverlayTelemetry {
    this.mesh?.dispose(false, false);
    this.mesh = undefined;
    const hearing = estimate?.kind === 'hearing';
    const samples = estimate ? (hearing ? estimate.audibleSamples : estimate.visibleSamples) : [];
    if (!estimate || samples.length === 0) return { meshes: 0, samples: 0 };

    const radius = Math.max(0.1, Math.min(0.4, estimate.spacingMeters * 0.17));
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (const sample of samples) {
      const y = sample.y + (hearing ? 0.065 : 0.055);
      if (hearing) {
        const thickness = radius * 0.22;
        this.pushQuad(positions, normals, indices, sample.x, y, sample.z, radius, thickness, 1);
        this.pushQuad(positions, normals, indices, sample.x, y, sample.z, radius, thickness, -1);
      } else {
        const vertex = positions.length / 3;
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
    }
    const mesh = new Mesh(hearing ? 'estimated-hearing-grid' : 'estimated-sight-grid', this.scene);
    const geometry = new VertexData();
    geometry.positions = positions;
    geometry.normals = normals;
    geometry.indices = indices;
    geometry.applyToMesh(mesh, false);
    mesh.material = hearing ? this.hearingMaterial : this.sightMaterial;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.mesh = mesh;
    return { meshes: 1, samples: samples.length };
  }

  dispose(): void {
    this.mesh?.dispose(false, false);
    this.mesh = undefined;
    this.sightMaterial.dispose();
    this.hearingMaterial.dispose();
  }

  private createMaterial(
    name: string,
    diffuse: Color3,
    emissive: Color3,
    alpha: number,
  ): StandardMaterial {
    const material = new StandardMaterial(name, this.scene);
    material.diffuseColor = diffuse;
    material.emissiveColor = emissive;
    material.alpha = alpha;
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.transparencyMode = Material.MATERIAL_ALPHABLEND;
    material.zOffset = -2;
    return material;
  }

  private pushQuad(
    positions: number[],
    normals: number[],
    indices: number[],
    x: number,
    y: number,
    z: number,
    radius: number,
    thickness: number,
    slope: 1 | -1,
  ): void {
    const vertex = positions.length / 3;
    positions.push(
      x - radius - thickness,
      y,
      z - slope * (radius - thickness),
      x - radius + thickness,
      y,
      z - slope * (radius + thickness),
      x + radius + thickness,
      y,
      z + slope * (radius - thickness),
      x + radius - thickness,
      y,
      z + slope * (radius + thickness),
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
  }
}
