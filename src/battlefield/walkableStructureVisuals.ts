import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type { ArenaBoundsMeters, WalkableStructure } from '../../packages/contracts/src/index.js';
import { isRampSolid, rampTopElevation } from '../../packages/simulation/src/rampGeometry.js';
import type { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { WalkableStructureGeometry } from '../../packages/simulation/src/walkableStructure.js';
import { createTimberCausewayArt } from './bridgeFordArt.js';

export interface WalkableStructureVisualTelemetry {
  platforms: number;
  stairs: number;
  ramps?: number;
  rock?: boolean;
  meshes: number;
  pickableMeshes: number;
  shadowCasters: number;
  raisedSurfaceId?: string;
  raisedElevationMeters?: number;
  raisedXRatio?: number;
  raisedYRatio?: number;
}

function timberMaterial(scene: Scene, name: string, diffuse: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = diffuse;
  value.specularColor = new Color3(0.035, 0.025, 0.015);
  value.roughness = 0.94;
  return value;
}

/** Observation-authored presentation of the exact collision solids used by raised walkways. */
export class WalkableStructureVisuals {
  private readonly root: TransformNode;
  private readonly platformMaterial: StandardMaterial;
  private readonly stairMaterial: StandardMaterial;
  private rockMaterial?: StandardMaterial;
  private meshes: Mesh[] = [];
  private signature = '';
  private telemetryValue: WalkableStructureVisualTelemetry = {
    platforms: 0,
    stairs: 0,
    meshes: 0,
    pickableMeshes: 0,
    shadowCasters: 0,
  };

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.root = new TransformNode('walkable-structure-root', scene);
    this.platformMaterial = timberMaterial(
      scene,
      'walkable-platform-timber',
      new Color3(0.37, 0.23, 0.11),
    );
    this.stairMaterial = timberMaterial(
      scene,
      'walkable-stair-timber',
      new Color3(0.29, 0.17, 0.075),
    );
  }

  update(
    definition: WalkableStructure | undefined,
    arena: ArenaBoundsMeters,
    rock = false,
    bridgeTerrain?: TerrainModel,
  ): WalkableStructureVisualTelemetry {
    const signature = JSON.stringify([definition, arena, rock, Boolean(bridgeTerrain)]);
    if (signature === this.signature) return this.telemetryValue;
    this.signature = signature;
    this.clear();
    if (!definition) {
      this.telemetryValue = {
        platforms: 0,
        stairs: 0,
        meshes: 0,
        pickableMeshes: 0,
        shadowCasters: 0,
      };
      return this.telemetryValue;
    }

    const geometry = new WalkableStructureGeometry(definition, arena, false, [], bridgeTerrain);
    for (const [solidIndex, solid] of geometry.solids.entries()) {
      const height = solid.heightMeters;
      const baseElevation = solid.baseElevationMeters ?? 0;
      const mesh = MeshBuilder.CreateBox(
        `walkable-${solid.obstacleId}`,
        {
          width: solid.boundsMeters.maxX - solid.boundsMeters.minX,
          depth: solid.boundsMeters.maxZ - solid.boundsMeters.minZ,
          height,
        },
        this.scene,
      );
      mesh.parent = this.root;
      mesh.position.set(
        (solid.boundsMeters.minX + solid.boundsMeters.maxX) / 2,
        baseElevation + height / 2,
        (solid.boundsMeters.minZ + solid.boundsMeters.maxZ) / 2,
      );
      if (isRampSolid(solid)) {
        const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
        const indices = mesh.getIndices()!;
        const normals: number[] = [];
        for (let index = 0; index < positions.length; index += 3) {
          if (positions[index + 1] <= 0) continue;
          positions[index + 1] =
            rampTopElevation(solid, {
              x: positions[index] + mesh.position.x,
              z: positions[index + 2] + mesh.position.z,
            }) - mesh.position.y;
        }
        VertexData.ComputeNormals(positions, indices, normals);
        mesh.setVerticesData(VertexBuffer.PositionKind, positions);
        mesh.setVerticesData(VertexBuffer.NormalKind, normals);
      }
      const platform = geometry.platforms[solidIndex];
      mesh.material = rock
        ? (this.rockMaterial ??= this.createRockMaterial())
        : platform
          ? this.platformMaterial
          : this.stairMaterial;
      mesh.isPickable = platform !== undefined;
      mesh.checkCollisions = true;
      mesh.receiveShadows = true;
      if (platform) {
        mesh.metadata = {
          moveSurfaceId: platform.surfaceId,
          moveSurfaceElevationMeters: platform.elevationMeters,
        };
      }
      this.shadows.addShadowCaster(mesh, false);
      this.meshes.push(mesh);
      if (platform && bridgeTerrain) {
        const planks = createTimberCausewayArt(this.scene, this.root, {
          boundsMeters: platform.boundsMeters,
          elevationMeters: platform.elevationMeters,
        });
        const material = planks.material;
        planks.onDisposeObservable.add(() => material?.dispose());
        this.meshes.push(planks);
      }
    }

    const raised = definition.platforms.find(({ surfaceId }) => surfaceId !== 'ground');
    const ramps = definition.stairs.filter(({ surfaceKind }) => surfaceKind === 'ramp').length;
    const shadowList = this.shadows.getShadowMap()?.renderList ?? [];
    this.telemetryValue = {
      platforms: definition.platforms.length,
      ...(rock ? { rock: true } : {}),
      stairs: definition.stairs.filter(({ surfaceKind }) => surfaceKind !== 'ramp').length,
      ...(ramps ? { ramps } : {}),
      meshes: this.meshes.length,
      pickableMeshes: this.meshes.filter(({ isPickable }) => isPickable).length,
      shadowCasters: this.meshes.filter((mesh) => shadowList.includes(mesh)).length,
      ...(raised
        ? {
            raisedSurfaceId: raised.surfaceId,
            raisedElevationMeters: raised.elevationMeters,
          }
        : {}),
    };
    return this.telemetryValue;
  }

  telemetry(): WalkableStructureVisualTelemetry {
    return this.telemetryValue;
  }

  dispose(): void {
    this.clear();
    this.root.dispose(false, false);
    this.platformMaterial.dispose();
    this.stairMaterial.dispose();
    this.rockMaterial?.dispose(false, true);
  }

  private createRockMaterial(): StandardMaterial {
    const result = new StandardMaterial('shelter-layered-rock', this.scene);
    result.specularColor = new Color3(0.018, 0.02, 0.021);
    result.roughness = 0.98;
    const texture = new DynamicTexture('shelter-rock-grain', 128, this.scene, true);
    const context = texture.getContext();
    context.fillStyle = '#77766e';
    context.fillRect(0, 0, 128, 128);
    for (let layer = 0; layer < 9; layer += 1) {
      const row = layer * 15;
      context.fillStyle = layer % 3 === 0 ? '#625e53' : '#85827a';
      context.beginPath();
      context.moveTo(0, row + 3);
      context.lineTo(32, row);
      context.lineTo(73, row + 5);
      context.lineTo(128, row + 2);
      context.lineTo(128, row + 6);
      context.lineTo(73, row + 9);
      context.lineTo(32, row + 4);
      context.lineTo(0, row + 7);
      context.fill();
    }
    texture.update();
    result.diffuseTexture = texture;
    return result;
  }

  private clear(): void {
    for (const mesh of this.meshes) {
      this.shadows.removeShadowCaster(mesh, false);
      mesh.dispose(false, false);
    }
    this.meshes = [];
  }
}
