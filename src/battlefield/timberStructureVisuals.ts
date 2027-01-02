import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';
import type {
  ArenaObstacle,
  ObservedStructure,
  StructureStatus,
} from '../../packages/contracts/src/index.js';

export interface StructureVisualTelemetry {
  structures: number;
  meshes: number;
  pickableMeshes: number;
  shadowCasters: number;
  debrisMeshes: number;
  status?: StructureStatus;
  visibility?: ObservedStructure['visibility'];
  observedTick?: number;
  solidBounds?: string;
}

interface StructureVisual {
  root: TransformNode;
  meshes: Mesh[];
  debrisMeshes: number;
  signature: string;
  solidBounds?: string;
}

function structureMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive = Color3.Black(),
): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = diffuse;
  value.emissiveColor = emissive;
  value.specularColor = new Color3(0.035, 0.025, 0.015);
  value.roughness = 0.94;
  return value;
}

function center(obstacle: ArenaObstacle): { x: number; z: number } {
  return {
    x: (obstacle.boundsMeters.minX + obstacle.boundsMeters.maxX) / 2,
    z: (obstacle.boundsMeters.minZ + obstacle.boundsMeters.maxZ) / 2,
  };
}

function timberLayout(obstacle: ArenaObstacle) {
  const width = obstacle.boundsMeters.maxX - obstacle.boundsMeters.minX;
  const depth = obstacle.boundsMeters.maxZ - obstacle.boundsMeters.minZ;
  return {
    span: Math.max(width, depth),
    thickness: Math.min(width, depth),
    rotation: depth > width ? Math.PI / 2 : 0,
  };
}

function visibleSolidBounds(meshes: readonly Mesh[]): string | undefined {
  const solids = meshes.filter((mesh) => mesh.isVisible && mesh.checkCollisions);
  if (!solids.length) return undefined;
  const boxes = solids.map((mesh) => {
    mesh.computeWorldMatrix(true);
    return mesh.getBoundingInfo().boundingBox;
  });
  return [
    Math.min(...boxes.map(({ minimumWorld }) => minimumWorld.x)),
    Math.max(...boxes.map(({ maximumWorld }) => maximumWorld.x)),
    Math.min(...boxes.map(({ minimumWorld }) => minimumWorld.z)),
    Math.max(...boxes.map(({ maximumWorld }) => maximumWorld.z)),
  ]
    .map((value) => Number(value.toFixed(3)))
    .join(',');
}

/** Observation-only timber presentation. Known collision geometry remains authoritative. */
export class TimberStructureVisuals {
  private readonly root: TransformNode;
  private readonly visuals = new Map<string, StructureVisual>();
  private readonly timber: StandardMaterial;
  private readonly darkTimber: StandardMaterial;
  private readonly charredTimber: StandardMaterial;
  private readonly iron: StandardMaterial;
  private readonly ash: StandardMaterial;
  private latest: readonly ObservedStructure[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.root = new TransformNode('observed-timber-structures', scene);
    this.timber = structureMaterial(scene, 'gate-timber', new Color3(0.39, 0.22, 0.095));
    this.darkTimber = structureMaterial(scene, 'gate-dark-timber', new Color3(0.22, 0.12, 0.055));
    this.charredTimber = structureMaterial(
      scene,
      'gate-charred-timber',
      new Color3(0.095, 0.07, 0.052),
      new Color3(0.045, 0.018, 0.006),
    );
    this.iron = structureMaterial(scene, 'gate-iron-bands', new Color3(0.16, 0.17, 0.16));
    this.ash = structureMaterial(scene, 'gate-ash', new Color3(0.105, 0.09, 0.075));
  }

  update(
    structures: readonly ObservedStructure[],
    knownObstacles: readonly ArenaObstacle[],
  ): StructureVisualTelemetry {
    this.latest = structures;
    const knownIds = new Set(knownObstacles.map(({ obstacleId }) => obstacleId));
    const expected = new Set<string>();
    for (const structure of structures) {
      const id = structure.obstacle.obstacleId;
      expected.add(id);
      const known = knownIds.has(id);
      const signature = JSON.stringify([
        structure.obstacle,
        structure.status,
        structure.visibility,
        known,
      ]);
      const current = this.visuals.get(id);
      if (current?.signature === signature) continue;
      if (current) this.disposeVisual(current);
      this.visuals.set(id, this.createVisual(structure, known, signature));
    }
    for (const [id, visual] of this.visuals) {
      if (expected.has(id)) continue;
      this.disposeVisual(visual);
      this.visuals.delete(id);
    }
    return this.telemetry();
  }

  visibleSolidCasters(): Mesh[] {
    return this.latest.flatMap(({ obstacle, visibility }) =>
      visibility === 'visible'
        ? (this.visuals.get(obstacle.obstacleId)?.meshes.filter((mesh) => mesh.checkCollisions) ??
          [])
        : [],
    );
  }

  telemetry(): StructureVisualTelemetry {
    const meshes = [...this.visuals.values()].flatMap((visual) => visual.meshes);
    const gate =
      this.latest.find(({ obstacle }) => obstacle.obstacleId === 'timber-gate') ?? this.latest[0];
    const shadowList = this.shadows.getShadowMap()?.renderList ?? [];
    return {
      structures: this.visuals.size,
      meshes: meshes.length,
      pickableMeshes: meshes.filter((mesh) => mesh.isPickable).length,
      shadowCasters: meshes.filter((mesh) => shadowList.includes(mesh)).length,
      debrisMeshes: [...this.visuals.values()].reduce(
        (total, visual) => total + visual.debrisMeshes,
        0,
      ),
      ...(gate
        ? {
            status: gate.status,
            visibility: gate.visibility,
            observedTick: gate.observedTick,
            solidBounds: this.visuals.get(gate.obstacle.obstacleId)?.solidBounds,
          }
        : {}),
    };
  }

  dispose(): void {
    for (const visual of this.visuals.values()) this.disposeVisual(visual);
    this.visuals.clear();
    this.root.dispose(false, false);
    for (const value of [this.timber, this.darkTimber, this.charredTimber, this.iron, this.ash])
      value.dispose();
  }

  private createVisual(
    structure: ObservedStructure,
    known: boolean,
    signature: string,
  ): StructureVisual {
    return structure.status === 'destroyed'
      ? this.createDebris(structure, signature)
      : this.createStandingGate(structure, known, signature);
  }

  private createStandingGate(
    structure: ObservedStructure,
    known: boolean,
    signature: string,
  ): StructureVisual {
    const obstacle = structure.obstacle;
    const { span, thickness, rotation } = timberLayout(obstacle);
    const location = center(obstacle);
    const base = obstacle.baseElevationMeters ?? 0;
    const root = new TransformNode(`structure-${obstacle.obstacleId}`, this.scene);
    root.parent = this.root;
    root.position.set(location.x, base, location.z);
    root.rotation.y = rotation;
    const meshes: Mesh[] = [];
    const charred = structure.status === 'burning' || structure.status === 'damaged';
    const boardMaterial = charred ? this.charredTimber : this.timber;
    const boardCount = 8;
    const boardWidth = span / boardCount;
    for (let index = 0; index < boardCount; index += 1) {
      const board = MeshBuilder.CreateBox(
        `gate-board-${index}`,
        {
          width: boardWidth,
          height: obstacle.heightMeters,
          depth: thickness,
        },
        this.scene,
      );
      board.position.set(-span / 2 + boardWidth * (index + 0.5), obstacle.heightMeters / 2, 0);
      board.material = index % 3 === 0 && !charred ? this.darkTimber : boardMaterial;
      this.configureStandingMesh(board, root, known, structure.visibility);
      board.checkCollisions = known;
      meshes.push(board);
    }
    for (const side of [-1, 1]) {
      for (const heightFraction of [0.27, 0.66]) {
        const band = MeshBuilder.CreatePlane(
          'gate-iron-band',
          {
            width: span * 0.96,
            height: Math.min(0.14, obstacle.heightMeters * 0.1),
            sideOrientation: Mesh.DOUBLESIDE,
          },
          this.scene,
        );
        band.position.set(
          0,
          obstacle.heightMeters * heightFraction,
          side * (thickness / 2 + 0.002),
        );
        band.material = this.iron;
        this.configureStandingMesh(band, root, false, structure.visibility);
        meshes.push(band);
      }
    }
    return { root, meshes, debrisMeshes: 0, signature, solidBounds: visibleSolidBounds(meshes) };
  }

  private configureStandingMesh(
    mesh: Mesh,
    root: TransformNode,
    known: boolean,
    visibility: ObservedStructure['visibility'],
  ): void {
    mesh.parent = root;
    mesh.visibility = visibility === 'last-seen' ? 0.72 : 1;
    mesh.isPickable = known;
    mesh.checkCollisions = false;
    mesh.receiveShadows = known;
    if (known) this.shadows.addShadowCaster(mesh, false);
  }

  private createDebris(structure: ObservedStructure, signature: string): StructureVisual {
    const obstacle = structure.obstacle;
    const { span, thickness, rotation } = timberLayout(obstacle);
    const location = center(obstacle);
    const root = new TransformNode(`structure-${obstacle.obstacleId}-debris`, this.scene);
    root.parent = this.root;
    root.position.set(location.x, obstacle.baseElevationMeters ?? 0, location.z);
    root.rotation.y = rotation;
    const meshes: Mesh[] = [];
    for (let index = 0; index < 6; index += 1) {
      const debris = MeshBuilder.CreateBox(
        `gate-debris-${index}`,
        { width: span * 0.24, height: 0.11, depth: Math.min(0.22, thickness * 0.18) },
        this.scene,
      );
      debris.position.set(
        -span * 0.34 + index * span * 0.135,
        0.07 + (index % 2) * 0.025,
        ((index % 3) - 1) * thickness * 0.14,
      );
      debris.rotation.y = (index - 2.5) * 0.16;
      debris.rotation.z = (index % 2 === 0 ? -1 : 1) * 0.035;
      debris.material = index % 3 === 0 ? this.ash : this.charredTimber;
      debris.parent = root;
      debris.visibility = structure.visibility === 'last-seen' ? 0.58 : 0.82;
      debris.isPickable = false;
      debris.checkCollisions = false;
      debris.receiveShadows = false;
      meshes.push(debris);
    }
    const scar = MeshBuilder.CreateDisc(
      'gate-scorch-scar',
      { radius: span * 0.3, tessellation: 24, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    scar.parent = root;
    scar.position.y = 0.012;
    scar.rotation.x = Math.PI / 2;
    scar.scaling.y = Math.min(1, thickness / span);
    scar.material = this.ash;
    scar.visibility = structure.visibility === 'last-seen' ? 0.42 : 0.62;
    scar.isPickable = false;
    scar.checkCollisions = false;
    scar.receiveShadows = false;
    meshes.push(scar);
    return { root, meshes, debrisMeshes: meshes.length, signature };
  }

  private disposeVisual(visual: StructureVisual): void {
    for (const mesh of visual.meshes) this.shadows.removeShadowCaster(mesh, false);
    visual.root.dispose(false, false);
  }
}
