# Dog and collar

The [bare-dog concept](../design/reference/animals/bare-dog.png) shows an alert Nordic dog with a cream chest, one ear folded and a curved brush tail. The [collar and handler studies](../design/reference/animals/README.md) show how the dog scales beside a warrior. Free and trained dogs share the same body. The viewing faction's trained dogs wear a [separate leather collar](#leather-collar). The [Green Axe handler](#green-axe-handler) and [Red Axe handler](#red-axe-handler) hold a leather lead when their dog is nearby.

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

## Leather collar

The [collared-dog concept](../design/reference/animals/collared-dog.png) adds one worn chestnut strap with an iron buckle and a ring at the throat. The generated sculpt has uneven paws, a twisted head, breaks around the muzzle and a second buckle on the far side. Keeping the fitted dog underneath preserves its face, scale and gait.

Run `sh tools/assets/import-collared-dog.sh "$HOME/Downloads/collared-dog.glb"` from the repository root. The [importer](../../tools/assets/import-collared-dog.mjs) checks the source SHA-256 `e7d637c0770e312cc63a33c5d4a1adfffbaf2cf8b38ada1b2eee338b73ef8b02`. Keep the original 699,600-triangle GLB outside Git.

The importer projects the leather grain between the rivets and buckle and isolates the original iron ring in its tilted plane. The [collar geometry](../../tools/assets/dog-collar.mjs) follows two measured sections through the ruff. The 4 cm strap flares over the chest, with a single shaped buckle, prong, keeper, riveted plate and connecting link. The ring follows the throat without an independent swing.

| Asset | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/dog-collar.glb) | 2,763 | Chestnut grain, rubbed seams, punched holes and worn iron on an embedded 2048 × 160 texture |
| [Formation](../../public/assets/dog-collar-low.glb) | 200 | Vertex colors on a simplified band, buckle, link and open ring |

Each file supplies one `DogCollar` mesh with the same 20-joint bind pose as `DogBody`. The renderer links the collar bones to the animated dog and uses the same camera thresholds. It only requests a collar for a visible dog listed in the faction's `warDogs` observations. Opposing handler associations are private. Losing sight removes the mesh and shadow. If neither collar file loads, the fitted body stays visible.

Inspect **reed-war-dog-1** in the [war dog drill](http://127.0.0.1:5173/?mode=command&arena=war-dogs&renderer=webgl). Compare the [concept and game](reference/animals/collared-dog-concept.png), [bare and equipped dog](reference/animals/collared-dog-before-after.png), [buckle and throat ring](reference/animals/collared-dog-hardware.png), [both profiles](reference/animals/collared-dog-both-sides.png), [front and rear](reference/animals/collared-dog-front-rear.png), [formation distance](reference/animals/collared-dog-formation.png) and [handler and release](reference/animals/collared-dog-team-motion.png). [Collar tests](../../tests/battlefield/dogCollar.test.ts) check both assets, the ring opening, joint compatibility and removal. The [browser tests](../../tests/browser/bareDog.spec.ts) check detail changes, motion, free dogs and missing files.

## Green Axe handler

The [Green Axe concept](../design/reference/animals/green-axe-handler.png) places the dog at the warrior's left hand. The axe hangs low in his right. The sculpt keeps the swept hair, bound beard, fur mantle and gold border on the green cloak. Its dog, lead and handler formed one connected mesh, with the lead passing through the muzzle. The game uses the existing collared dog so it can move and respond to commands independently.

Run `sh tools/assets/import-green-axe-handler.sh "$HOME/Downloads/green_axe_handler.glb"` from the repository root. Keep the original 699,796-triangle ComfyUI sculpt outside Git. The [importer](../../tools/assets/import-green-axe-handler.mjs) checks SHA-256 `3971683dad89a664468a3b43ae0b98ed75be3da286f564ddbd6882ec20c1aa97`. It isolates the warrior, levels the soles, corrects the turned boot and restores the eyes. It separates the fingers and axe from the tunic, closes the cut surfaces and fits the haft to the 75 cm equipment profile.

| Asset | Triangles including optional equipment | Use |
| --- | ---: | --- |
| [Inspection](../../public/assets/green-axe-handler.glb) | 47,854 | Textured warrior, axe, shield and leader clasp |
| [Formation](../../public/assets/green-axe-handler-low.glb) | 3,398 | Same 21-joint rig with baked vertex colors |

The [battlefield](../../src/battlefield/scene.ts) selects this model for an on-foot Reed Norse axe warrior identified by a handler association in the viewing faction's observations. The standard Green Axe covers failed loads. A commanded release or recall keeps the handler's appearance. The shield appears for guard, block and attack poses when equipped.

The [lead](../../src/battlefield/dogLead.ts) runs from the animated left hand to the moving throat ring. It appears during idle and march while the dog is following or holding within 2.4 m of the grip. The strap stays on the same flank while the chest obstructs a direct path. Release, recall, combat poses or a missing endpoint hide the strap. It has no effect on simulation, movement or sight.

In the [war dog drill](http://127.0.0.1:5173/?mode=command&arena=war-dogs&renderer=webgl), inspect **reed-war-dog-1**, then try **Hold dog**, **Release dog** and **Recall dog** at **1×**. The [concept comparison](reference/animals/green-axe-handler-concept.png) stages the two game models side by side. The [previous and new handler](reference/animals/green-axe-handler-before-after.png), [both sides](reference/animals/green-axe-handler-both-sides.png), [formation and rear](reference/animals/green-axe-handler-formation-rear.png) and [release](reference/animals/green-axe-handler-gameplay.png) use the drill positions. See also the [face and grip](reference/animals/green-axe-handler-face-lead.png) and [rig poses](reference/animals/green-axe-handler-poses.png).

[Model tests](../../tests/battlefield/axeHandler.test.ts) check both factions at both detail levels, sole heights, axe length and skin stretch through the swing. [Lead tests](../../tests/battlefield/dogLead.test.ts) cover the collar attachment and routing. [Browser tests](../../tests/browser/greenAxeHandler.spec.ts) cover camera changes, handler selection, commands and fallback.

## Red Axe handler

The [Red Axe concept](../design/reference/animals/red-axe-handler.png) shows a cropped beard, a crimson mantle with cream edging, two belt pouches and a low axe. The dog stands beside the left hand. The supplied sculpt joined the dog and handle to the warrior, including a strip of leather fused to the tunic.

Run `sh tools/assets/import-red-axe-handler.sh "$HOME/Downloads/red_axe_handler.glb"` from the repository root. Keep the 699,702-triangle ComfyUI source outside Git. The [importer](../../tools/assets/import-red-axe-handler.mjs) checks SHA-256 `a0a467ab3233d1c9a8a3be282dd9577d15f14e097500d3a8e5a0c672da2fffe0`. It levels the soles, rotates the splayed boot under the knee, reshapes the brow and restores the eyes. After cutting away the baked lead it rebuilds the thumb and the tunic border. The [shared handler rig](../../tools/assets/axe-handler-rig.mjs) separates the axe from the hand, fits the 75 cm haft and keeps the cloak clear of the swing.

| Asset | Triangles including optional equipment | Use |
| --- | ---: | --- |
| [Inspection](../../public/assets/red-axe-handler.glb) | 48,436 | Textured warrior, axe, shield and leader clasp |
| [Formation](../../public/assets/red-axe-handler-low.glb) | 3,424 | Same 21-joint rig with baked vertex colors |

Open [Combined Skirmish in spectator mode](http://127.0.0.1:5173/?mode=command&arena=combined-skirmish&size=24&spectate=1&renderer=webgl). Choose **View faction → Hill**, **Selected group → hill-handler**, then inspect **hill-handler-1** or **hill-war-dog-1**. The optional `spectate=1` runs both sides under CPU control. Each view uses its own faction's observations. Only Hill sees the handler association, collar and lead for this pair. The normal Red Axe covers a failed model load. The [browser tests](../../tests/browser/redAxeHandler.spec.ts) check both camera distances, switching factions and fallback.

The [concept comparison](reference/animals/red-axe-handler-concept.png) stages the animated dog beside the handler. In the [battlefield view](reference/animals/red-axe-handler-gameplay.png) the dog starts ahead of him. Compare the [previous and new handler](reference/animals/red-axe-handler-before-after.png), [both sides](reference/animals/red-axe-handler-both-sides.png), [formation and rear](reference/animals/red-axe-handler-formation-rear.png), [face and grip](reference/animals/red-axe-handler-face-lead.png) and [rig poses](reference/animals/red-axe-handler-poses.png). At close range the repaired side border has a smoother finish than the woven front panel.
