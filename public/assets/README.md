# Shieldwall warrior assets

Both the Norse and Frankish scenarios use the fitted Green (Reed) and Red (Hill) sculpts. Every role has an inspection GLB and a corresponding `-low.glb` formation mesh. The 15 pairs cover eight infantry roles, two mounted spearmen, four handlers and one seated driver. The Hill driver has an oxblood mantle.

Run `docker compose run --build --rm assets pnpm assets:generate` to rebuild formation variants from the tracked inspection GLBs. Run `docker compose run --build --rm tools pnpm assets:validate` to check the fitted pairs. To change an inspection sculpt, use its importer and original input first.

## Loader contract

- glTF 2.0 binary (`.glb`), meters, Y-up, feet on `y = 0`, and character front along +Z.
- One skin named `WarriorRig`, shared joint names and hierarchy across factions and detail levels, with inverse bind matrices and weighted `JOINTS_0`/`WEIGHTS_0` data on every primitive.
- Every fitted model supplies `Body` and `LeaderCloak` (the leadership clasp). Optional gear includes `Shield`, `Spear`, `Sword`, `Axe`, `Bow`, `Quiver`, `StowedShield` and `StowedSword`. The [gear adapter](../../src/battlefield/fittedWarriorGear.ts) fits the Frankish profiles, supplies missing hand-held gear and stows the archer’s spear.
- Cyclic clips are `Idle`, `March`, `Guard` and `GuardMarch`. The one-shot clips are `Melee`, `Thrust`, `Bow`, `GuardMelee`, `GuardThrust`, `Hit`, `Block` and `Fall`. Every clip animates the shared skin with quaternion rotation tracks. The [bow animation](../../tools/assets/bow-pose.mjs) uses the first frame for a relaxed carry and adds a translation track for `BowNock`, a child of `Hand.L` that moves the centre of the string. Close inspection attaches a display arrow there until release. Guard clips place the round shield ahead and to the warrior’s left. The battlefield samples these clips from observed tick and movement data.
- The formation metadata records the inspection file hash. Keep the two versions together when updating an asset.

### Character appearance

The [appearance system](../../src/battlefield/warriorAppearance.ts) uses the fitted sculpt’s hair mask and stable warrior ID to vary beard, hair and jaw. The archer keeps his own body and quiver with a sword, dagger or spear. Role-specific fallback assets take precedence over the faction’s formation spearman or swordsman.

## Original source and provenance

The [historical kit design](../../docs/design/historical-asset-kit.md) records the references and the [shared rig helpers](../../tools/assets/generate-warriors.mjs) supply bones, animations and export code for the fitted models.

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

## Archived procedural roster

The eight old bodies and the early spearman study are excluded from the game. For a historical comparison only, run `docker compose run --build --rm tools sh -c 'node tools/assets/generate-warriors.mjs && pnpm assets:validate --legacy'`. This writes under the container’s `test-results/legacy-warriors/` directory. Rebuild published releases from their tagged source.
