# Dromedary and water packs

The [bare-dromedary study](../design/reference/animals/bare-dromedary.png) sets the single hump, long curved neck, dark throat fringe, calloused knees and broad padded feet. Free and pack dromedaries share one body. Water Delivery adds a [fitted harness and removable pair of flasks](#pack-dromedary). The [two handler studies](../design/reference/animals/README.md) show how the carrier scales beside a warrior.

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

## Pack dromedary

The [pack study](../design/reference/animals/pack-dromedary.png) shows an indigo wool blanket with rust stripes, cream diamonds and a short fringe. Chestnut straps hold a wooden frame around the hump. Each flank carries one stoppered flask in its own sling.

Run `sh tools/assets/import-pack-dromedary.sh "$HOME/Downloads/pack_dromedary.glb"` from the repository root. The [importer](../../tools/assets/import-pack-dromedary.mjs) checks the original 699,782-triangle sculpt against SHA-256 `b0278fc2e341f94bc875ca48f2d0b5d03c6507838dc0480799400c2a2461bb6b`. Keep that source outside Git.

The source combines the animal and the equipment into one mesh. Its far side has an extra blue pouch, a tail-like tuft over the blanket and a flattened container on the shoulder. The importer projects the intact near side and uses the existing bare body. The [flask fit](../../tools/assets/dromedary-water.mjs) uses the outline, surface relief and painted leather of the near vessel, closes its back and mirrors the complete load. The [harness fit](../../tools/assets/dromedary-harness.mjs) follows the two shoulders and cheeks separately. It rebuilds the obscured blanket under the flasks so unloading reveals continuous woven panels. [Rails, straps and fittings](../../tools/assets/dromedary-gear.mjs) use the same joint layout at both distances.

| Equipment | Inspection triangles | Formation triangles |
| --- | ---: | ---: |
| Halter, harness, blanket and frame | [15,116](../../public/assets/dromedary-harness.glb) | [1,724](../../public/assets/dromedary-harness-low.glb) |
| Both water flasks and their slings | [8,932](../../public/assets/dromedary-water.glb) | [1,056](../../public/assets/dromedary-water-low.glb) |

[Animal visuals](../../src/battlefield/animalVisuals.ts) links the gear to the body’s 20 joints and follows the observed pack state. The halter moves with the head and neck. Loading and unloading add and remove both vessels together, leaving the blanket and harness in place. If the harness fails to load, the procedural saddle and packs remain available. If just the flasks fail to load, the fitted harness can still appear with the procedural pair. The ground cargo markers and simulation rules are unchanged.

In the [wide Water Delivery yard](http://127.0.0.1:5173/?mode=command&arena=water-delivery&water-delivery-layout=wide&renderer=webgl), choose **Inspect animal → Dromedary · cairo-water-camel**. The first view shows the empty frame. Start **1×** to watch the camel kneel and load. Select the camel again to recenter the view during the walk.

Compare the [concept and in-game model](reference/animals/pack-dromedary-concept.png), [previous and fitted packs](reference/animals/pack-dromedary-before-after.png), [both sides](reference/animals/pack-dromedary-both-sides.png), [front and rear](reference/animals/pack-dromedary-front-rear.png), [halter and pack details](reference/animals/pack-dromedary-details.png), [empty and loaded frame](reference/animals/pack-dromedary-loading.png), [kneeling and walking](reference/animals/pack-dromedary-kneeling.png) and [formation view](reference/animals/pack-dromedary-formation.png). The WebGL captures use fixed cameras and hide unrelated actors and selection markers.
