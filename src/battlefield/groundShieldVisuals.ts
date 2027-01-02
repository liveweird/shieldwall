import {
  Color3,
  MeshBuilder,
  StandardMaterial,
  type Mesh,
  type Scene,
  type ShadowGenerator,
} from '@babylonjs/core';
import type { GroundShield } from '../../packages/contracts/src/index.js';
import { getShieldProfile } from '../../packages/simulation/src/equipment.js';

type ShieldVisual = { board: Mesh; boss: Mesh };

export class GroundShieldVisuals {
  private readonly shields = new Map<string, ShieldVisual>();
  private readonly wood: StandardMaterial;
  private readonly iron: StandardMaterial;

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.wood = new StandardMaterial('field-shield-wood', scene);
    this.wood.diffuseColor = new Color3(0.42, 0.26, 0.14);
    this.iron = new StandardMaterial('field-shield-iron', scene);
    this.iron.diffuseColor = new Color3(0.29, 0.31, 0.32);
  }

  update(shields: readonly GroundShield[] = []): void {
    const visible = new Set(shields.map(({ shieldId }) => shieldId));
    for (const [id, shield] of this.shields) {
      if (visible.has(id)) continue;
      this.remove(shield);
      this.shields.delete(id);
    }
    for (const shield of shields) {
      const profile = getShieldProfile(shield.shieldProfileId);
      if (!profile) continue;
      let visual = this.shields.get(shield.shieldId);
      if (!visual) {
        const name = `ground-shield-${shield.shieldId}`;
        const board = MeshBuilder.CreateCylinder(
          `${name}-board`,
          {
            diameter: profile.diameterMeters,
            height: profile.boardThicknessMeters,
            tessellation: 24,
          },
          this.scene,
        );
        const boss = MeshBuilder.CreateCylinder(
          `${name}-boss`,
          { diameterTop: 0.12, diameterBottom: 0.18, height: 0.049, tessellation: 12 },
          this.scene,
        );
        board.material = this.wood;
        boss.material = this.iron;
        boss.parent = board;
        boss.position.y = (profile.boardThicknessMeters + 0.049) / 2;
        for (const mesh of [board, boss]) {
          mesh.isPickable = false;
          mesh.receiveShadows = true;
          this.shadows.addShadowCaster(mesh, false);
        }
        visual = { board, boss };
        this.shields.set(shield.shieldId, visual);
      }
      const { x, y, z } = shield.positionMeters;
      visual.board.position.set(x, y + profile.boardThicknessMeters / 2 + 0.002, z);
    }
  }

  dispose(): void {
    this.update();
    this.wood.dispose();
    this.iron.dispose();
  }

  private remove({ board, boss }: ShieldVisual): void {
    this.shadows.removeShadowCaster(board, false);
    this.shadows.removeShadowCaster(boss, false);
    board.dispose();
  }
}
