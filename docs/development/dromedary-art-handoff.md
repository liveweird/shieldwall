# Bare dromedary

The [bare-dromedary study](../design/reference/animals/bare-dromedary.png) sets the single hump, long curved neck, dark throat fringe, calloused knees and broad padded feet. Free and pack dromedaries share one body. The saddle and water packs in Water Delivery still use the existing separate geometry. The [harness and handler studies](../design/reference/animals/README.md) are references for later work.

## Rebuild the models

Run `sh tools/assets/import-bare-dromedary.sh "$HOME/Downloads/bare_dromedary.glb"` from the repository root. Keep the 699,818-triangle ComfyUI source outside Git. The [importer](../../tools/assets/import-bare-dromedary.mjs) checks SHA-256 `fa3a2d1de214573686a5118f3e9e5cd17cd660709b3d62bd976f155c312083bd` because the corrections depend on this sculpt.

The single-view reconstruction leans sideways, turns the muzzle away from the line of travel and leaves the four soles at different heights. The [fit](../../tools/assets/dromedary-fit.mjs) straightens the neck and hump over the torso, aligns the skull and adjusts each leg and foot separately. The forefeet and hindfeet retain a slight stagger. The coat pass warms the original yellow ochre and restores the irises, pupils and highlights across texture seams. In game the coat looks darker and smoother than the study, with heavier eyelids and less pronounced tufts.

| Asset | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/bare-dromedary.glb) | 42,000 | Embedded 2048 px color and 1024 px material and normal maps |
| [Formation](../../public/assets/bare-dromedary-low.glb) | 3,598 | Vertex colors sampled from the fitted coat |

Both models use one `DromedaryBody` mesh and the same 20-joint `DromedaryRig`, in metres with Y up and +Z forward. The [animal profile](../../packages/simulation/src/animalProfiles.ts) sets a 1.82 m shoulder height, 2.42 m eye height and 1.65 m clearance radius. The standing model fits within 1.562 m of its root in plan view. The [rig](../../src/battlefield/dromedaryRig.ts) uses observed travel to animate a walk and a same-side pace. The skin keeps the belly stable between strides and separates the hanging tail from the adjacent hock.

## Inspect in the game

Open [Dromedary Yard](http://127.0.0.1:5173/?mode=command&arena=dromedary&dromedary-layout=wide&renderer=webgl) and choose **Inspect animal → yard-dromedary**. Orbit from the three-quarter view to check leg spacing and start **1×** to see the pace. Choose **Overlook** to return to formation distance. [Animal visuals](../../src/battlefield/animalVisuals.ts) requests inspection detail within 12 m and retains it out to 15 m. The procedural body covers loading and failed requests. In [Water Delivery](http://127.0.0.1:5173/?mode=command&arena=water-delivery&renderer=webgl), inspect **cairo-water-camel** to check kneeling and loading.

Compare the [concept and in-game model](reference/animals/bare-dromedary-concept.png), [previous and fitted bodies](reference/animals/bare-dromedary-before-after.png), [both sides](reference/animals/bare-dromedary-both-sides.png), [front and rear](reference/animals/bare-dromedary-front-rear.png), [portrait](reference/animals/bare-dromedary-portrait.png), [formation distance](reference/animals/bare-dromedary-formation.png) and [standing and pacing](reference/animals/bare-dromedary-motion.png). The WebGL comparisons use fixed cameras and hide unrelated actors and selection markers.
