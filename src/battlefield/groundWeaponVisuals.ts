import { Color3, MeshBuilder, StandardMaterial, TransformNode, type Scene } from '@babylonjs/core';
import type { GroundWeapon } from '../../packages/contracts/src/index.js';
import { getWeaponProfile } from '../../packages/simulation/src/equipment.js';

export class GroundWeaponVisuals {
  private readonly weapons = new Map<string, TransformNode>();
  private readonly wood: StandardMaterial;
  private readonly metal: StandardMaterial;

  constructor(private readonly scene: Scene) {
    this.wood = new StandardMaterial('field-weapon-wood', scene);
    this.wood.diffuseColor = new Color3(0.27, 0.15, 0.08);
    this.metal = new StandardMaterial('field-weapon-metal', scene);
    this.metal.diffuseColor = new Color3(0.68, 0.71, 0.73);
  }

  update(weapons: readonly GroundWeapon[]): void {
    const visible = new Set(weapons.map(({ weaponId }) => weaponId));
    for (const [weaponId, root] of this.weapons) {
      if (visible.has(weaponId)) continue;
      root.dispose();
      this.weapons.delete(weaponId);
    }
    for (const weapon of weapons) {
      let root = this.weapons.get(weapon.weaponId);
      if (!root) {
        const profile = getWeaponProfile(weapon.weaponProfileId);
        if (!profile) continue;
        const head = profile.headLengthMeters;
        const length = profile.lengthMeters;
        root = new TransformNode(`ground-${weapon.weaponId}`, this.scene);
        const handle = MeshBuilder.CreateBox(
          `${weapon.weaponId}-handle`,
          { width: 0.046, height: 0.034, depth: length - head },
          this.scene,
        );
        handle.position.z = -head / 2;
        handle.material = this.wood;
        handle.isPickable = false;
        handle.parent = root;
        const blade = MeshBuilder.CreateBox(
          `${weapon.weaponId}-blade`,
          { width: profile.kind === 'axe' ? 0.2 : 0.074, height: 0.022, depth: head },
          this.scene,
        );
        blade.position.z = (length - head) / 2;
        blade.material = this.metal;
        blade.isPickable = false;
        blade.parent = root;
        root.rotation.y = Math.PI / 5;
        this.weapons.set(weapon.weaponId, root);
      }
      const { x, y, z } = weapon.positionMeters;
      root.position.set(x, y + 0.035, z);
    }
  }

  dispose(): void {
    for (const root of this.weapons.values()) root.dispose();
    this.weapons.clear();
    this.wood.dispose();
    this.metal.dispose();
  }
}
