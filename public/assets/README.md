# Shieldwall representative warrior assets

The first Norse kit carries the S13 shieldwall poses and S21 field equipment on four generated GLB files.

- `warrior-reed-high.glb`
- `warrior-reed-low.glb`
- `warrior-hill-high.glb`
- `warrior-hill-low.glb`

Run `node tools/assets/generate-warriors.mjs` from the repository root in the project's Node 24 tools container to reproduce them. The generator uses only the Node.js standard library. The generated GLBs are self-contained. Each high-detail binary embeds its small color/grain atlas PNG. Each low-detail binary embeds a four-texel, non-color metallic/roughness palette used only to preserve the original Body materials in one render primitive.

## Loader contract

- glTF 2.0 binary (`.glb`), meters, Y-up, feet on `y = 0`, and character front along +Z.
- One skin named `WarriorRig`, shared joint names and hierarchy across factions and detail levels, with inverse bind matrices and weighted `JOINTS_0`/`WEIGHTS_0` data on every primitive.
- Renderable mesh and mesh-node names are exactly `Body`, `Shield`, `Spear`, `Sword`, `Axe`, `Bow`, `Quiver`, and `LeaderCloak`. Each equipment node is independently selectable. `extras.role` supplies the lowercase semantic role. `extras.defaultVisible` is true only for `Body` so a loader explicitly chooses the desired loadout.
- Cyclic clips are `Idle`, `March`, `Guard` and `GuardMarch`. The one-shot clips are `Melee`, `Thrust`, `Bow`, `GuardMelee`, `GuardThrust`, `Hit`, `Block` and `Fall`. Every clip animates the shared skin with quaternion rotation tracks. Guard clips place the round shield ahead and to the warrior’s left. The battlefield samples these clips from observed tick and movement data.
- Root-level `extras.shieldwall` records faction, quality, axes, nominal 1.94 m human height, mesh names, and animation names.

High-detail files use rounder silhouettes, shield-rim fittings, beard and helmet detail, wrapped shins, a layered cloak and more arrows. Cloth, leather and wood share an embedded grain and stripe atlas. Low detail uses fewer segments and fewer arrows while preserving semantic mesh names, joints and clips. Its Body alone combines the original Cloth, Skin, LeatherWood and Iron source parts into one primitive: linear float `COLOR_0` stores their original base-color factors, the original `TEXCOORD_0` remains intact, and texel-center `TEXCOORD_1` samples an embedded nearest-filtered, non-mipmapped palette whose G and B channels carry roughness and metallic values. Source vertex/index ranges remain in the primitive extras for validation. Equipment meshes and materials remain separate and selectable. Both detail levels draw their equipment dimensions from [the simulation measurement table](../../packages/simulation/src/equipmentMeasurements.json). Asset validation checks the glTF binaries, low-Body packing and palette equivalence, and visible equipment spans against those dimensions.

## Original source and provenance

The generator creates all mesh geometry, rigging, animation keyframes, colors, materials and texture pixels for Shieldwall. The [historical kit design](../../docs/design/historical-asset-kit.md) records the archaeological references and the choices made to keep the stylized roster easy to read.
