# Shieldwall graphics and model handoff

This is the starting point for an external art agent working in this repository. Shieldwall has **two different graphics sources**: generated character GLBs and scenery built in TypeScript at runtime. There is no single master model or texture file. The tactical battlefield uses Babylon.js; [the older rendering prototype](../../src/prototype/graphics/scene.ts) has its own procedural scene and character quality comparison.

## Find the source

| Work | Edit or inspect | Output / runtime consumer |
| --- | --- | --- |
| Norse and Frankish warriors, gear, rig, clips, and embedded texture pixels | [Warrior generator](../../tools/assets/generate-warriors.mjs), [Norse measurements](../../packages/simulation/src/equipmentMeasurements.json), [Frankish measurements](../../packages/simulation/src/frankishEquipmentMeasurements.json) | Eight tracked [GLBs](../../public/assets/README.md) under `public/assets/`; [battlefield asset selection](../../src/battlefield/scene.ts) and [warrior loader](../../src/battlefield/warriorRig.ts) |
| Arena palette, ground, water, vegetation, and snow | [Arena art parameters](../../src/battlefield/arenaArt.ts), [terrain mesh](../../src/battlefield/terrainMesh.ts) | [Battlefield scene](../../src/battlefield/scene.ts) builds the geometry from observed terrain |
| Buildings, obstacles, ferries, animals, and other scene objects | [Cliff Hamlet](../../src/battlefield/cliffHamletArt.ts), [Frankish Estate](../../src/battlefield/frankishEstateArt.ts), [timber structures](../../src/battlefield/timberStructureVisuals.ts), [walkable structures](../../src/battlefield/walkableStructureVisuals.ts), [ferries](../../src/battlefield/ferryVisuals.ts), [animals](../../src/battlefield/animalVisuals.ts) | [Battlefield scene](../../src/battlefield/scene.ts) and the associated visual modules |
| Art direction and visual evidence | [Norse kit](../design/historical-asset-kit.md), [Frankish Estate](../design/frankish-estate.md), [M4 art checkpoint](m4-assets-checkpoint.md), [reference captures](reference/m4-assets/meadow-arena-art.png) | PNG captures are references, not source textures |

The JavaScript and JSON sources generate open glTF 2.0 binary (`.glb`) files. The generator embeds PNG image data **inside** each GLB: a small color/grain atlas and a shield board grain texture in high detail and a four-texel metallic/roughness palette in low detail. There are no separate PNG texture files to edit. Scenery colors, meshes, and the barricade's `DynamicTexture` are created at runtime in the linked TypeScript modules. Do not edit a generated GLB as the only copy of a change: regeneration would overwrite it.

## Character loader contract

The detailed [asset contract and provenance](../../public/assets/README.md) is authoritative. In brief, the loader expects meters, Y-up, feet on `y = 0`, front along +Z, one `WarriorRig` skin with common joints across faction and detail variants, and selectable mesh nodes named `Body`, `Shield`, `Spear`, `Sword`, `Axe`, `Bow`, `Quiver`, and `LeaderCloak`. Each mesh carries role/default-visibility metadata. All variants share the 12 named animation clips listed in the asset contract. The battlefield chooses gear and samples poses from observed battle state. The [asset validator](../../tools/validate-assets.mjs) also checks glTF structure, dimensions, the low-detail Body packing, and embedded palette equivalence. Preserve these names and semantics when proposing a replacement pipeline.

Warrior files form a culture × faction × detail matrix: `warrior-{reed|hill}-{high|low}.glb` for Norse and `warrior-frankish-{reed|hill}-{high|low}.glb` for Frankish. [Asset selection](../../src/battlefield/scene.ts) chooses the culture from the observed ruleset and loads from `/assets/`; a missing variant is not an isolated cosmetic omission.

## Work and verify

Keep authored art changes in their source modules or generator, and include all affected variants. Keep scenery aligned with the authoritative terrain and obstacle footprints; decorative details must not silently change collision, movement, sight, picking, or faction observation. For a proposed asset, deliver editable source, generated output if applicable, the intended loader integration, and before/after captures at formation and inspection distance.

Use the repository's containers for generation and checks from the repository root:

```sh
docker compose run --build --rm assets pnpm assets:generate
docker compose run --build --rm tools pnpm assets:validate
docker compose run --build --rm browser pnpm test:browser tests/browser/arenaArt.spec.ts tests/browser/warriorArt.spec.ts
```

After regenerating all eight GLBs, check the diff for unintended changes. Run the broader `docker compose run --build --rm tools pnpm verify` before integration. Save full check logs under ignored `test-results/`, as required by [repository guidance](../../AGENTS.md). The [M4 art checkpoint](m4-assets-checkpoint.md) records the original arena and warrior browser cases and captures.

## Provenance

The current [warrior asset record](../../public/assets/README.md) says its geometry, rigging, animations, materials, and texture pixels are original procedural Shieldwall output. [Norse](../design/historical-asset-kit.md) and [Frankish](../design/frankish-estate.md) design notes cite the historical references that informed the original game art. Keep a source and rights record for any proposed outside image, model, font, or texture before it is added to the repository, and identify which files are newly authored versus generated. Do not assume a historical reference image can be redistributed as an asset.
