# Shieldwall representative warrior assets

The stylized Norse roster carries the S13 shieldwall poses and S21 field equipment on four generated GLB files. It is designed to keep faction, role and facing legible both in formation overview and close inspection without using external game assets.

- `warrior-reed-high.glb`
- `warrior-reed-low.glb`
- `warrior-hill-high.glb`
- `warrior-hill-low.glb`

The early Carolingian roster uses the same rig, clips, semantic mesh names and faction/detail matrix:

- `warrior-frankish-reed-high.glb`
- `warrior-frankish-reed-low.glb`
- `warrior-frankish-hill-high.glb`
- `warrior-frankish-hill-low.glb`

Run `docker compose run --build --rm assets pnpm assets:generate` from the repository root to reproduce the eight roster models and the optional preview. The generator uses only the Node.js standard library. The generated GLBs are self-contained. Each high-detail binary embeds a cloth and leather atlas PNG and a procedural shield-board grain PNG. Each low-detail binary embeds a four-texel, non-color metallic/roughness palette used only to preserve the original Body materials in one render primitive.

The S22b pass refreshes both cultures. The Norse spear kit pairs a nasal helmet with a shorter belted tunic. Axemen have swept hair and archers wear fitted wool caps. Frankish retainers wear open-faced, segmented iron helmets with cheek guards and longer tunics with woven borders. Reed uses cool cloth and ochre reeds on the shield. Hill uses warmer shield paint, with a ridge motif on the Norse shield and a stepped cross on the Frankish shield. Their measured equipment dimensions still come from the applicable culture's measurement table.

## Loader contract

- glTF 2.0 binary (`.glb`), meters, Y-up, feet on `y = 0`, and character front along +Z.
- One skin named `WarriorRig`, shared joint names and hierarchy across factions and detail levels, with inverse bind matrices and weighted `JOINTS_0`/`WEIGHTS_0` data on every primitive.
- Renderable mesh and mesh-node names are exactly `Body`, `Shield`, `Spear`, `Sword`, `Axe`, `Bow`, `Quiver`, and `LeaderCloak`. Each equipment node is independently selectable. `extras.role` supplies the lowercase semantic role. `extras.defaultVisible` is true only for `Body` so a loader explicitly chooses the desired loadout.
- Cyclic clips are `Idle`, `March`, `Guard` and `GuardMarch`. The one-shot clips are `Melee`, `Thrust`, `Bow`, `GuardMelee`, `GuardThrust`, `Hit`, `Block` and `Fall`. Every clip animates the shared skin with quaternion rotation tracks. The [bow animation](../../tools/assets/bow-pose.mjs) uses the first frame for a relaxed carry and adds a translation track for `BowNock`, a child of `Hand.L` that moves the centre of the string. Close inspection attaches a display arrow there until release. Guard clips place the round shield ahead and to the warrior’s left. The battlefield samples these clips from observed tick and movement data.
- Root-level `extras.shieldwall` records the S22b art revision, faction, quality, axes, nominal 1.94 m human height, mesh names, and animation names.

Both levels use fitted tunics, broad turnshoes, tapered limbs, shaped sleeves, a raised quiver and a draped leader mantle. High detail adds woven hems, belt pouches, leg wraps, facial fittings, grained shield planks, metal shield rivets and a cloak clasp with inset detail. The generator bakes occlusion into vertex colors before packing the detailed body into fabric, mantle, hardware and complexion primitives. The [distance sculpt](../../tools/assets/warrior-distance.mjs) uses the same primary silhouettes with simpler profiles and fewer fittings. Its Body alone combines the original Cloth, Skin, LeatherWood and Iron source parts into one primitive: linear float `COLOR_0` stores their original base-color factors, the original `TEXCOORD_0` remains intact, and texel-center `TEXCOORD_1` samples an embedded nearest-filtered, non-mipmapped palette whose G and B channels carry roughness and metallic values. Source vertex/index ranges remain in the primitive extras for validation. Equipment meshes and materials remain separate and selectable. Both detail levels draw their equipment dimensions from the applicable [Norse](../../packages/simulation/src/equipmentMeasurements.json) or [Frankish](../../packages/simulation/src/frankishEquipmentMeasurements.json) measurement table. Asset validation checks both bundles, the glTF binaries, shared rig/clip contract, low-Body packing and palette equivalence, and visible equipment spans against those dimensions.

### Character appearance

`Body` node extras carry the faction, culture and named vertex ranges in `appearance`. The [battlefield](../../src/battlefield/warriorAppearance.ts) fits the face, hair and beard to a repeatable profile selected by warrior ID. It removes unused surfaces from the index buffer for that role. A generic GLB viewer shows the combined source parts, including alternative headwear. Inspect the finished kit in the game using **Warrior angle**. The renderer reuses geometry within each source mesh, role and profile. Clothing, gear selection and pose continue to use the shared rig.

Each marked range must contain complete triangles. The validator checks the ranges after high-detail packing and low-detail palette merging. Keep the two distance models aligned when changing the head, hair or mantle.

## Original source and provenance

The generator creates all mesh geometry, rigging, animation keyframes, colors, materials and texture pixels for the eight base kits and the procedural inspection baseline. The [historical kit design](../../docs/design/historical-asset-kit.md) records the archaeological references and the choices made to keep the stylized roster easy to read.

The [S22b art direction and concept](../../docs/design/warrior-redesign.md) record the roster design and the concept image provenance.

## Red Sword

The owner supplied `red_sword.glb` for adaptation in Shieldwall. The ComfyUI source has SHA-256 `ff93785dd29a9172e70ffd596e51ed511e6723c03a1c8435b782f19e685b93dc`. Keep the original outside the web bundle. No separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-red-sword.sh ~/Downloads/red_sword.glb` followed by `sh tools/assets/generate-imported-warrior-lods.sh red-sword` from the repository root. The [adapter](../../tools/assets/import-red-sword.mjs) fits the supplied sword and shield to the [shared sword rig](../../tools/assets/sword-rig.mjs). The [surface corrections](../../tools/assets/red-sword-materials.mjs) repair the face and clothing and restore the ivory shield emblem. Both detail levels use `Body`, `Sword`, `Shield` and `LeaderCloak`. See the [in-game comparison](../../docs/design/warrior-redesign.md#red-sword).

## Red Bow

The owner supplied `red_bow.glb` for adaptation in Shieldwall. The ComfyUI source has SHA-256 `3ca4c90b3591bcae7a9f30057619878bfb92f08b0ed6f2fa30196f80547650b8`. Keep the original outside the web bundle. No separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-red-bow.sh ~/Downloads/red_bow.glb` followed by `sh tools/assets/generate-imported-warrior-lods.sh red-bow` from the repository root. The [adapter](../../tools/assets/import-red-bow.mjs) restores the eyes, masks the hair and separates the archer, bow and quiver. The [shared bow rig](../../tools/assets/bow-rig.mjs) fits the stave to the measured self bow, replaces the broken cord with a moving string and fits Hill’s shield and sword in both held and stowed positions. See the [in-game comparison](../../docs/design/warrior-redesign.md#red-bow).

## Red Axe

The owner supplied `red_axe.glb` for adaptation in Shieldwall. The ComfyUI source has SHA-256 `bc03b1ba289e41d39de3e8cc47dae669e1e192b4d22d30586737e6c1cfebd42c`. Keep the original outside the web bundle. No separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-red-axe.sh ~/Downloads/red_axe.glb` and then `sh tools/assets/generate-imported-warrior-lods.sh red-axe` from the repository root. The [adapter](../../tools/assets/import-red-axe.mjs) repairs the face and mantle and fits the axe. The [common axe rig](../../tools/assets/axe-rig.mjs) adds a grip-relative round shield with the Hill stepped cross. Both detail levels use `Body`, `Axe`, `Shield` and `LeaderCloak`. See the [in-game comparison](../../docs/design/warrior-redesign.md#red-axe).

## Red Pike

The owner supplied `red_pike.glb` for adaptation in Shieldwall. The ComfyUI source has SHA-256 `bafd62b9367abc94ccdbc9ca4c4f0ffd03e222170209a449f0740793d62487db`. Keep the original outside the web bundle. No separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-red-pike.sh ~/Downloads/red_pike.glb` and then `sh tools/assets/generate-imported-warrior-lods.sh red-pike` from the repository root. The [adapter](../../tools/assets/import-red-pike.mjs) levels the sculpt, fits its spear and shield to the measured kit, repairs the eyes and maps the hair and beard for appearance variations. It uses the shared [spear poses](../../tools/assets/pike-pose.mjs). Both models have `Body`, `Spear`, `Shield` and `LeaderCloak` on the common rig. The [in-game comparison](../../docs/design/warrior-redesign.md#red-pike) shows the Hill infantry loadout.

## Green Pike

The owner supplied `green_pike.glb` for adaptation in Shieldwall. The source identifies ComfyUI as its generator. The original mesh and textures came from that file. No separate redistribution license was supplied. Keep the 50 MB input outside the web bundle and confirm rights before external distribution. Its SHA-256 is `47955efffb9029f6f2608415acaaf4f2da076f6138293058d63d74846c15a96a`.

Run `sh tools/assets/import-green-pike.sh ~/Downloads/green_pike.glb` from the repository root. The [wrapper](../../tools/assets/import-green-pike.sh) mounts the input read-only and installs pinned meshoptimizer and sharp versions inside a disposable asset container. The [adapter](../../tools/assets/import-green-pike.mjs) checks the source hash, simplifies the textured surface, fits the common rig and clips, separates the measured spear and shield, and adds a gilt leader clasp. It writes the self-contained `green-pike.glb` with embedded JPEG base color, packed occlusion/roughness/metallic and normal maps. The source-specific cuts and bone landmarks need refitting for any other sculpt.

Reed Norse spear-and-shield infantry use this sculpt. The `Body` extras include strand indices for the twelve appearance profiles. The other nodes are `Shield`, `Spear` and `LeaderCloak`. Dropping the spear or changing to another kit switches back to the full roster asset. The [Green Pike checks](../../tests/battlefield/greenPike.test.ts) cover validation, budget, grip seams, appearance and animation.

## Green Axe

The owner supplied `green_axe.glb` for adaptation in Shieldwall. The source identifies ComfyUI as its generator. Its SHA-256 is `76c4601ae566b99e15d042dda73b866dba9cbc83642e8ad5ffc8eaf35b88a1ce`. Keep the 53 MB input outside the bundle. As with Green Pike, no separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-green-axe.sh ~/Downloads/green_axe.glb` from the repository root. The [shared importer](../../tools/assets/import-sculpt.mjs) verifies and simplifies the source, fits the rig and packages the embedded maps. The [axeman adapter](../../tools/assets/import-green-axe.mjs) corrects the eyes, knee fabric and cloak tint on the supplied surface, separates the axe at the grip and fits the animation tracks. The shield and leader clasp come from Shieldwall. The resulting `green-axe.glb` supplies `Body`, `Axe`, `Shield` and `LeaderCloak`. Its close-view and equipment fallback rules match Green Pike’s for the corresponding loadout.

## Green Sword

The owner supplied `green_sword.glb` for adaptation in Shieldwall. The ComfyUI source has SHA-256 `19d5349c4f1b06781fa08b3e50a0da0cb506686e87207405ceedbc2006e6e8b5`. Keep that file outside the bundle. As with the other supplied sculpts, no separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-green-sword.sh ~/Downloads/green_sword.glb`, then `sh tools/assets/generate-imported-warrior-lods.sh sword` from the repository root. The [adapter](../../tools/assets/import-green-sword.mjs) fits the sword and original round shield, weights the cloak, and adds a leader clasp. The [material definitions](../../tools/assets/sword-materials.mjs) and [texture baker](../../tools/assets/bake-sculpt.mjs) restore the damaged side of the sculpt and rebuild its surface maps. The fitted and reduced files contain `Body`, `Shield`, `Sword` and `LeaderCloak`. See the [art comparison](../../docs/design/warrior-redesign.md#green-sword).

## Green Bow

The owner supplied `green_bow.glb` for adaptation in Shieldwall. The source identifies ComfyUI as the generator. Its SHA-256 is `cf4fbe3cdec2ede18ee7f85318fb9625be1679b51547604bb60839d612f11caa`. Keep the original file outside the bundle. As with the other supplied sculpts, no separate redistribution license was supplied. Confirm rights before external distribution.

Run `sh tools/assets/import-green-bow.sh ~/Downloads/green_bow.glb` from the repository root. The [archer adapter](../../tools/assets/import-green-bow.mjs) fits the supplied tunic, cap, bow and quiver to the common skeleton. It uses Shieldwall’s [bow pose solver](../../tools/assets/bow-pose.mjs) and replaces the baked cord with a string that follows `BowNock`. The fitted shield, sword, scabbard and leader clasp are Shieldwall geometry. The resulting `green-bow.glb` contains `Body`, `Bow`, `Quiver`, `Shield`, `Sword`, `StowedShield`, `StowedSword` and `LeaderCloak`. Archers keep this body and quiver when switching between the bow and their standard melee kit.

## Fitted distance variants

Run `sh tools/assets/generate-imported-warrior-lods.sh pike axe bow sword red-pike red-axe red-bow red-sword` to regenerate the reduced models from the fitted GLBs. The generator simplifies the meshes, bakes the source base colors into vertices and preserves the skeleton, fitted equipment and animation clips. Each reduced GLB records the SHA-256 of its fitted input. Regenerate it when the fitted source changes. The game loads the reduced asset at formation distance and keeps it visible while the close asset loads.

## Procedural inspection baseline

`warrior-norse-spearman-preview.glb` preserves the earlier one-warrior inspection baseline. The [head sculpt](../../tools/assets/norse-spearman-head.mjs), [clothing and grip](../../tools/assets/norse-spearman-clothing.mjs) and [baked shading](../../tools/assets/norse-spearman-finish.mjs) are editable JavaScript meshes and original Shieldwall work. The preview shares the detailed Reed Norse sculpt and clips with the standard roster. The opt-in camera now compares Green Pike against the regular lineup without loading the baseline file. To regenerate the review model, run `docker compose run --build --rm assets pnpm assets:generate --spearman-preview`.
