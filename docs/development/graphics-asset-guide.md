# Shieldwall graphics and model handoff

This is the starting point for an external art agent working in this repository. Shieldwall has procedural warrior GLBs, a fitted character import and scenery built in TypeScript at runtime. There is no single master model or texture file. The tactical battlefield uses Babylon.js; [the older rendering prototype](../../src/prototype/graphics/scene.ts) has its own procedural scene and character quality comparison.

## Find the source

| Work | Edit or inspect | Output / runtime consumer |
| --- | --- | --- |
| Norse and Frankish warriors, gear, rig, clips, and embedded texture pixels | [Warrior generator](../../tools/assets/generate-warriors.mjs), [Norse measurements](../../packages/simulation/src/equipmentMeasurements.json), [Frankish measurements](../../packages/simulation/src/frankishEquipmentMeasurements.json) | Eight roster models and an optional spearman preview [GLB set](../../public/assets/README.md) under `public/assets/`; [battlefield asset selection](../../src/battlefield/scene.ts) and [warrior loader](../../src/battlefield/warriorRig.ts) |
| Fitted Reed Norse infantry | [Green Pike](../../tools/assets/import-green-pike.mjs), [Green Axe](../../tools/assets/import-green-axe.mjs), [Green Bow](../../tools/assets/import-green-bow.mjs), [Green Sword](../../tools/assets/import-green-sword.mjs) and [input provenance](../../public/assets/README.md#green-pike) | `public/assets/green-{pike,axe,bow,sword}{,-low}.glb` loaded on demand by the battlefield |
| Fitted Hill Norse infantry | [Red Pike](../../tools/assets/import-red-pike.mjs), [Red Axe](../../tools/assets/import-red-axe.mjs), [Red Bow](../../tools/assets/import-red-bow.mjs), [Red Sword](../../tools/assets/import-red-sword.mjs) and [input provenance](../../public/assets/README.md#red-pike) | `public/assets/red-{pike,axe,bow,sword}{,-low}.glb` for Hill spear, axe and sword infantry on foot with shields and foot archers with bows in hand |
| Fitted horse | [Source and fitting notes](mounted-art-handoff.md#bare-horse), [importer](../../tools/assets/import-bare-horse.mjs), [landmarks](../../tools/assets/horse-fit.mjs) | `public/assets/bare-horse{,-low}.glb`, [animal visuals](../../src/battlefield/animalVisuals.ts) and [gait rig](../../src/battlefield/horseRig.ts) |
| Arena palette, ground, water, vegetation, and snow | [Arena art parameters](../../src/battlefield/arenaArt.ts), [terrain mesh](../../src/battlefield/terrainMesh.ts) | [Battlefield scene](../../src/battlefield/scene.ts) builds the geometry from observed terrain |
| Buildings, obstacles, ferries, animals, and other scene objects | [Cliff Hamlet](../../src/battlefield/cliffHamletArt.ts), [Frankish Estate](../../src/battlefield/frankishEstateArt.ts), [timber structures](../../src/battlefield/timberStructureVisuals.ts), [walkable structures](../../src/battlefield/walkableStructureVisuals.ts), [ferries](../../src/battlefield/ferryVisuals.ts), [animals](../../src/battlefield/animalVisuals.ts) | [Battlefield scene](../../src/battlefield/scene.ts) and the associated visual modules |
| Art direction and visual evidence | [Norse kit](../design/historical-asset-kit.md), [Frankish Estate](../design/frankish-estate.md), [M4 art checkpoint](m4-assets-checkpoint.md), [reference captures](reference/m4-assets/meadow-arena-art.png) | PNG captures are references, not source textures |

The JavaScript and JSON sources generate open glTF 2.0 binary (`.glb`) files. The generator embeds PNG image data **inside** each GLB: a small color/grain atlas and a shield board grain texture in high detail and a four-texel metallic/roughness palette in low detail. There are no separate PNG texture files to edit. Scenery colors, meshes, and the barricade's `DynamicTexture` are created at runtime in the linked TypeScript modules. Do not edit a generated GLB as the only copy of a change: regeneration would overwrite it.

## Character loader contract

The [warrior art direction](../design/warrior-redesign.md) shows the current gameplay captures and inspection angles. The generator assembles the [head](../../tools/assets/norse-spearman-head.mjs), [clothes and anatomy](../../tools/assets/norse-spearman-clothing.mjs), [shading and proportions](../../tools/assets/norse-spearman-finish.mjs) and [distance mesh](../../tools/assets/warrior-distance.mjs) for both cultures and factions.

The detailed [asset contract and provenance](../../public/assets/README.md) is authoritative. In brief, the loader expects meters, Y-up, feet on `y = 0`, front along +Z, one `WarriorRig` skin with common joints across faction and detail variants, and selectable mesh nodes named `Body`, `Shield`, `Spear`, `Sword`, `Axe`, `Bow`, `Quiver`, and `LeaderCloak`. Each mesh carries role/default-visibility metadata. All variants share the 12 named animation clips listed in the asset contract. The [bow pose source](../../tools/assets/bow-pose.mjs) solves arm rotations from the grip and drawing hand positions. Keep the `BowNock` translation channel on the `Bow` clip so the string follows the draw. The battlefield chooses gear and samples poses from observed battle state. The [asset validator](../../tools/validate-assets.mjs) also checks glTF structure, dimensions, the low-detail Body packing, and embedded palette equivalence. Preserve these names and semantics when proposing a replacement pipeline.

Base warrior files form a culture × faction × detail matrix: `warrior-{reed|hill}-{high|low}.glb` for Norse and `warrior-frankish-{reed|hill}-{high|low}.glb` for Frankish. [Asset selection](../../src/battlefield/scene.ts) chooses the culture from the observed ruleset and loads from `/assets/`; a missing variant is not an isolated cosmetic omission.

The fitted Green infantry specialize Reed Norse loadouts with a round shield and the matching weapon. Red Pike supplies Hill Norse spearmen on foot with an open-faced helmet, red cloak and stepped-cross shield. Red Axe carries the same shield emblem and wears a folded mantle with no helmet. Red Sword carries the stepped-cross shield and wears a red cap with an ivory band. Green Bow and Red Bow specialize Reed and Hill archers respectively while the bow is in hand. Red Bow is limited to infantry on foot. Each supplies its body, held equipment and leader clasp on the common skeleton. Both archers also have stowed equipment and a moving string. Rebuild the inspection models with their individual importers, then run `sh tools/assets/generate-imported-warrior-lods.sh pike axe bow sword red-pike red-axe red-bow red-sword` to derive the formation versions from the fitted assets. See the [generation and provenance notes](../../public/assets/README.md#fitted-distance-variants).

Run `docker compose run --build --rm tools pnpm test tests/battlefield/greenPike.test.ts tests/battlefield/importedWarriorDistance.test.ts` for asset and rig checks. The [distance browser checks](../../tests/browser/importedWarriorDistance.spec.ts) exercise both camera directions, asset failures and weapon changes.

## Work and verify

Keep authored art changes in their source modules or generator, and include all affected variants. Keep scenery aligned with the authoritative terrain and obstacle footprints; decorative details must not silently change collision, movement, sight, picking, or faction observation. For a proposed asset, deliver editable source, generated output if applicable, the intended loader integration, and before/after captures at formation and inspection distance.

Use the repository's containers for generation and checks from the repository root:

```sh
docker compose run --build --rm assets pnpm assets:generate
docker compose run --build --rm tools pnpm assets:validate
docker compose run --build --rm browser pnpm test:browser tests/browser/arenaArt.spec.ts tests/browser/warriorArt.spec.ts
```

After regenerating the roster and preview, check the diff for unintended changes. Run the broader `docker compose run --build --rm tools pnpm verify` before integration. Save full check logs under ignored `test-results/`, as required by [repository guidance](../../AGENTS.md). The [M4 art checkpoint](m4-assets-checkpoint.md) records the original arena and warrior browser cases and captures.

## Provenance

The eight base kits and inspection baseline are procedural Shieldwall output. The [Red Pike](../../public/assets/README.md#red-pike), [Red Axe](../../public/assets/README.md#red-axe), [Red Bow](../../public/assets/README.md#red-bow), [Red Sword](../../public/assets/README.md#red-sword), [Green Pike](../../public/assets/README.md#green-pike), [Green Axe](../../public/assets/README.md#green-axe), [Green Bow](../../public/assets/README.md#green-bow) and [Green Sword](../../public/assets/README.md#green-sword) records distinguish the supplied textured sculpts from the game rig and fitted equipment. [Norse](../design/historical-asset-kit.md) and [Frankish](../design/frankish-estate.md) design notes cite the historical references that informed the original game art. Keep a source and rights record for any proposed outside image, model, font, or texture before it is added to the repository, and identify which files are newly authored versus generated. Do not assume a historical reference image can be redistributed as an asset.
