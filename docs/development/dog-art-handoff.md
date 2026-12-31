# Bare dog

The [bare-dog concept](../design/reference/animals/bare-dog.png) shows an alert Nordic dog with a cream chest, one ear folded and a curved brush tail. The [collar and handler studies](../design/reference/animals/README.md) show how the dog scales beside a warrior. Free and trained dogs currently share the bare body. The collar and lead are separate design studies.

## Rebuild the models

Run `sh tools/assets/import-bare-dog.sh "$HOME/Downloads/bare_dog.glb"` from the repository root. Keep the original 699,598-triangle ComfyUI sculpt outside Git. The [dog importer](../../tools/assets/import-bare-dog.mjs) checks SHA-256 `b45c4565134b11b385c650e8fb6857809802b5543810912106bb1a70b0563400` because the corrections depend on this specific mesh.

The source has a sideways drift from the ribcage to the hips, a head turned about 45 degrees and four different sole heights. The [fit](../../tools/assets/dog-fit.mjs) aligns the spine to +Z, turns the skull back toward the direction of travel and levels the four paws independently. The leg centres keep a slight stagger. The coat, ear shapes, muzzle and tail come from the sculpt. The color pass lifts dark fur and restores the pupils and catchlights across the original texture seams.

| Asset | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/bare-dog.glb) | 42,000 | Embedded 2048 px color and 1024 px material and normal maps |
| [Formation](../../public/assets/bare-dog-low.glb) | 3,200 | Vertex colors sampled from the fitted coat |

The [animal importer](../../tools/assets/import-animal.mjs) also builds the bare horse. For the dog it takes joint weights into account when simplifying the fitted mesh, especially around the elbows and thighs. Both detail levels use one `DogBody` mesh and the same 20-joint `DogRig`. Coordinates are in metres with Y up. The [simulation profile](../../packages/simulation/src/animalProfiles.ts) sets a 0.55 m shoulder height, 0.64 m torso length and 0.58 m clearance radius.

## Inspect in the game

Open the [free-animal yard](http://127.0.0.1:5173/?mode=command&arena=free-animals&renderer=webgl) and choose **Inspect animal → yard-dog**. Orbit to check the paws and folded ear, then choose **Overlook** to return to formation distance. [Animal visuals](../../src/battlefield/animalVisuals.ts) requests inspection detail within 8 m and keeps it until the camera moves beyond 10 m. The existing procedural dog covers loading and failed requests.

In the [war dog drill](http://127.0.0.1:5173/?mode=command&arena=war-dogs&renderer=webgl), inspect **reed-war-dog-1**, choose **Release dog** and start **1×**. The [rig](../../src/battlefield/dogRig.ts) derives the walk and diagonal trot from distance travelled between observed ticks. The elbow, wrist, stifle and hock bend independently while each paw stays level in stance. Head and tail motion also follows battle time. The dog folds its legs when incapacitated.

Compare the [concept and in-game model](reference/animals/bare-dog-concept.png), [previous and fitted dog](reference/animals/bare-dog-before-after.png), [both sides](reference/animals/bare-dog-both-sides.png), [front and rear](reference/animals/bare-dog-front-rear.png), [portrait](reference/animals/bare-dog-portrait.png), [formation distance](reference/animals/bare-dog-formation.png) and [handler and movement views](reference/animals/bare-dog-team-motion.png). The WebGL studies use fixed camera angles and hide unrelated actors for comparison. The in-game coat reads darker than the painted study.

The [pose sheet](reference/animals/bare-dog-poses.png) shows standing, walking, trotting and incapacitated poses from three angles. [Asset tests](../../tests/battlefield/bareDog.test.ts) check glTF validity, dimensions, paw placement and detail budgets. [Rig tests](../../tests/battlefield/dogRig.test.ts) cover stance on level ground, the trot, pause and the lowered pose. [Browser tests](../../tests/browser/bareDog.spec.ts) cover camera changes, missing models and release in the war dog drill.
