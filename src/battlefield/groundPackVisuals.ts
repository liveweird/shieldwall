import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';
import type { GroundPackContact } from '../../packages/contracts/src/index.js';

interface GroundPackVisual {
  root: TransformNode;
  meshes: Mesh[];
}

/** Observation-only rendering for a balanced pair of ground water packs. */
export class GroundPackVisuals {
  private readonly root: TransformNode;
  private readonly live = new Map<string, GroundPackVisual>();
  private readonly remembered = new Map<string, GroundPackVisual>();
  private readonly packMaterial: StandardMaterial;
  private readonly memoryMaterial: StandardMaterial;

  constructor(
    scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.root = new TransformNode('observed-ground-packs', scene);
    this.packMaterial = new StandardMaterial('ground-water-pack', scene);
    this.packMaterial.diffuseColor = new Color3(0.3, 0.17, 0.08);
    this.packMaterial.roughness = 0.96;
    this.memoryMaterial = new StandardMaterial('ground-water-pack-memory', scene);
    this.memoryMaterial.diffuseColor = new Color3(0.72, 0.5, 0.2);
    this.memoryMaterial.emissiveColor = new Color3(0.14, 0.08, 0.02);
  }

  update(contacts: readonly GroundPackContact[]): void {
    const liveIds = new Set<string>();
    const rememberedIds = new Set<string>();
    for (const contact of contacts) {
      const target = contact.visibility === 'visible' ? this.live : this.remembered;
      const other = contact.visibility === 'visible' ? this.remembered : this.live;
      const expected = contact.visibility === 'visible' ? liveIds : rememberedIds;
      expected.add(contact.cargoId);
      this.remove(other, contact.cargoId);
      let visual = target.get(contact.cargoId);
      if (!visual) {
        visual = this.create(contact.cargoId, contact.visibility === 'visible');
        target.set(contact.cargoId, visual);
      }
      visual.root.position.set(
        contact.positionMeters.x,
        contact.positionMeters.y,
        contact.positionMeters.z,
      );
    }
    for (const cargoId of this.live.keys())
      if (!liveIds.has(cargoId)) this.remove(this.live, cargoId);
    for (const cargoId of this.remembered.keys())
      if (!rememberedIds.has(cargoId)) this.remove(this.remembered, cargoId);
  }

  dispose(): void {
    for (const cargoId of [...this.live.keys()]) this.remove(this.live, cargoId);
    for (const cargoId of [...this.remembered.keys()]) this.remove(this.remembered, cargoId);
    this.root.dispose(false, false);
    this.packMaterial.dispose();
    this.memoryMaterial.dispose();
  }

  private create(cargoId: string, visible: boolean): GroundPackVisual {
    const scene = this.root.getScene();
    const root = new TransformNode(`ground-pack-${cargoId}`, scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    if (visible) {
      for (const side of [-1, 1]) {
        const pack = MeshBuilder.CreateBox(
          `ground-pack-${cargoId}-${side}`,
          { width: 0.62, height: 0.72, depth: 0.88 },
          scene,
        );
        pack.parent = root;
        pack.position.set(side * 0.38, 0.36, 0);
        pack.material = this.packMaterial;
        pack.isPickable = false;
        pack.receiveShadows = true;
        this.shadows.addShadowCaster(pack, false);
        meshes.push(pack);
      }
    } else {
      const marker = MeshBuilder.CreateTorus(
        `ground-pack-memory-${cargoId}`,
        { diameter: 1.1, thickness: 0.08, tessellation: 24 },
        scene,
      );
      marker.parent = root;
      marker.position.y = 0.05;
      marker.material = this.memoryMaterial;
      marker.isPickable = false;
      meshes.push(marker);
    }
    return { root, meshes };
  }

  private remove(collection: Map<string, GroundPackVisual>, cargoId: string): void {
    const visual = collection.get(cargoId);
    if (!visual) return;
    for (const mesh of visual.meshes) {
      this.shadows.removeShadowCaster(mesh, false);
      mesh.dispose(false, false);
    }
    visual.root.dispose(false, false);
    collection.delete(cargoId);
  }
}
