# Mounted horse, rider and tack art brief

Build a compact Norse-period riding horse, seated rider pose, saddle, girth, bridle and reins as a coordinated set. Give the horse a readable silhouette at formation distance and defined anatomy, coat, mane and tack at inspection distance. Use the same horse body for free, ridden and draft roles. Fit a separate draft harness for carts and carriages. The initial horse scale is 1.32 m at the withers with a torso about 1.39 m long. [Animal dimensions and animation design](../design/animals.md)

## Bare horse

The [bare horse study](../design/reference/mounted/bare-horse.png) supplied the visual target for the owner's single-view ComfyUI sculpt `bare_horse.glb` (SHA-256 `3de7c0dff0c1284ef453a516d9965cd58d655832db3881e792c237b30baeba8f`). The original stays outside the repository. Both game assets derive from its mesh and embedded maps. The other [riding and draft references](../design/reference/mounted/README.md) remain separate studies.

Run `sh tools/assets/import-bare-horse.sh "$HOME/Downloads/bare_horse.glb"` from the repository root. The [importer](../../tools/assets/import-bare-horse.mjs) rejects a different source because the [fit](../../tools/assets/horse-fit.mjs) uses this sculpt's measured landmarks. It aligns the spine to +Z, removes the slope through the soles, recenters the muzzle and barrel, corrects the unequal eye depths and fits each leg separately. The color pass restores the eyes and reduces yellow on the inner thighs. The bay coat, dark points, mane, tail and white star come from the sculpt.

| Asset | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/bare-horse.glb) | 42,000 | Embedded 2048 px color and 1024 px material and normal maps |
| [Formation](../../public/assets/bare-horse-low.glb) | 3,600 | Vertex colors sampled from the fitted coat before simplification |

Both use one `HorseBody` mesh and the same 16-joint `HorseRig`, with metres, Y up and soles at ground level. The [runtime rig](../../src/battlefield/horseRig.ts) poses the neck, head, tail and four three-joint leg chains from observations. The cart and saddle remain separate from this skin. The original procedural body covers loading and failed requests. The simulation owns the 1.32 m withers profile and 1.22 m clearance radius.

Use the [free animals drill](http://127.0.0.1:5173/?mode=command&arena=free-animals&renderer=webgl) and choose the yard horse under **Inspect animal**. **Overlook** returns to formation distance. [Asset checks](../../tests/battlefield/bareHorse.test.ts), [pose checks](../../tests/battlefield/horseRig.test.ts) and [browser checks](../../tests/browser/bareHorse.spec.ts) cover the fitted pair.

The [concept comparison](reference/mounted/bare-horse-concept.png) shows a darker bay under battlefield lighting and a fuller tail closer to the hindquarters. The [inspection comparison](reference/mounted/bare-horse-reverse.png) and [formation comparison](reference/mounted/bare-horse-formation.png) use matched camera positions for the procedural and fitted bodies.

The [close view](reference/mounted/bare-horse-portrait.png) shows the face and coat. The [mounted canter](reference/mounted/bare-horse-canter.png) shows the rider on the new body with the provisional saddle. The original stepping test measures hoof placement on a straight, level path. The [graded contact checks](#contact-qualification) cover the cart and carriage through turns on mud.

## Riding tack

The [riding horse concept](../design/reference/mounted/riding-horse.png) shows an ochre pad, carved leather saddle, girth, stirrups, bridle and loose reins. The owner's single-view `saddled_horse.glb` supplied one continuous mesh. It had a twisted seat, one stirrup and a rein embedded in the far shoulder. Keeping the corrected bare horse underneath the separate equipment preserves the same gait and proportions through mounting and dismounting.

Run `sh tools/assets/import-saddled-horse.sh "$HOME/Downloads/saddled_horse.glb"` from the repository root. The [importer](../../tools/assets/import-saddled-horse.mjs) checks the source SHA-256 `d9d38d2bf894359e0dbf2386a5f8be35f7be2b3372ffcb850907b70111dc1bd3`. It extracts and mirrors the intact iron. The [surface projection](../../tools/assets/riding-surface.mjs) measures saddle depth around the barrel and transfers the original leather and wool from the embedded color map. The [fit](../../tools/assets/riding-tack.mjs) straightens the seat, mirrors the intact skirt, and rebuilds the straps, buckles and rings around the fitted body. The stitched leather uses the saddle's grain.

| Asset | Additional triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/riding-tack.glb) | 15,876 | Embedded 1024 px color map |
| [Formation](../../public/assets/riding-tack-low.glb) | 1,488 | Vertex colors sampled from the inspection model |

Each file adds one skinned `RidingTack` mesh. Its first 16 joints share the horse's bind pose. The head drives the bridle and bit. Four additional joints turn and advance the two irons, gather the rein ends toward the shield hand, and lift the far rein over the mane. The [rider pose](../../src/battlefield/warriorRig.ts) uses calibrated thigh, shin and boot rotations. The cart and carriage share a [driver pose](../../src/battlefield/cartDriver.ts) with separate offsets for their benches and footboards.

| Landmark in horse space (metres) | X | Y | Z |
| --- | ---: | ---: | ---: |
| Seated hips | 0 | 1.410 | 0 |
| Hanging iron tread | ±0.303 | 0.665 | −0.050 |
| Occupied iron tread | ±0.340 | 0.665 | 0.145 |
| Loose rein ends | 0 | 1.355 | 0.124 |
| Gathered rein ends | −0.216 | 1.455 | 0.339 |

In the [mounted approach drill](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl), choose **Inspect animal → reed-mount-1** to view the unoccupied saddle. Use **Mount horse** and **1×** to seat the rider. The [asset and attachment tests](../../tests/battlefield/ridingTack.test.ts), [boot checks](../../tests/battlefield/warriorRig.test.ts) and [browser checks](../../tests/browser/ridingTack.spec.ts) cover the fitted equipment. Spear riders use the animated left-hand grip on the seated pike, infantry pike or substitute body. Archers and riders without a usable grip use the fixed target above. See the [contact checks](#contact-qualification) for the poses and detail levels covered.

The [concept comparison](reference/mounted/riding-horse-concept.png) shows the darker coat under battlefield lighting and the shorter drop of the empty reins. Compare the hanging irons from [both sides](reference/mounted/riding-horse-both-sides.png) and [the front](reference/mounted/riding-horse-front.png), then check the occupied treads [with the earlier Green Pike pose](reference/mounted/riding-horse-seated.png) and [at a canter](reference/mounted/riding-horse-canter.png). The WebGL captures hide order markers and the nearby standing rider for clarity.

## Mounted Green Pike

The [mounted concept](../design/reference/mounted/green-pike.png) sets the forward seat, green cloak, upright spear and gold reeds on a round shield. The supplied `mounted_green_pike.glb` combines rider, horse and tack in one mesh. The [importer](../../tools/assets/import-mounted-green-pike.mjs) isolates the seated rider so the existing horse and saddle can keep moving through mounting, riding and dismounting.

Run `sh tools/assets/import-mounted-green-pike.sh "$HOME/Downloads/mounted_green_pike.glb"` from the repository root. The adapter checks SHA-256 `296244d5bd593de47add2134bc0566cef884f674193b903326aa669b98642c6a` and reads the fitted [infantry Green Pike](../../public/assets/green-pike.glb) for the head, boots and leg wraps. The source head faced sideways and had hollow eyes. Its boots included parts of the stirrups. The infantry parts keep the same soldier recognizable across the handoff, including his hair variation. The mounted sculpt supplies the torso, cloak, tunic, sleeves and hands. The adapter repairs the pale patches on the far side and closes the gaps at the seat and wrists.

The [equipment fit](../../tools/assets/mounted-pike-gear.mjs) restores a 0.90 m round shield with the original painted reeds and a planked back. The source shaft stopped inside the horse. A continuous 2.20 m spear now crosses the right grip and clears the boot. The seated pose is built into both assets. In rider space the hips sit at Y 0.960 m, the left grip at (−0.216, 1.005, 0.339) and the spear grip at (0.415, 1.410, 0.431). Adding the 0.450 m seated elevation places the boots on the occupied treads. The reins follow the animated left hand.

| Asset | Triangles including leader clasp | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/mounted-green-pike.glb) | 53,539 | Combined rider and infantry textures |
| [Formation](../../public/assets/mounted-green-pike-low.glb) | 2,960 | Vertex colors sampled from the inspection model |

Compare the [concept and game](reference/mounted/mounted-green-pike-concept.png), [previous and current riders](reference/mounted/mounted-green-pike-before-after.png), [portrait](reference/mounted/mounted-green-pike-portrait.png), [both sides](reference/mounted/mounted-green-pike-both-sides.png) and [front and rear](reference/mounted/mounted-green-pike-front-rear.png). Check the silhouette [at formation distance](reference/mounted/mounted-green-pike-formation.png) and the seat [at a canter](reference/mounted/mounted-green-pike-canter.png).

The [pose tests](../../tests/battlefield/mountedGreenPike.test.ts) check both boots, hit recoil and spear reach at both detail levels. The [WebGL tests](../../tests/browser/mountedGreenPike.spec.ts) cover the rein grip, detail changes, dismounting and fallback to the infantry model if the mounted files cannot load. The rider fit leaves simulation reach, movement and contact rules unchanged.

## Mounted Red Pike

The [mounted Red Pike concept](../design/reference/mounted/red-pike.png) shows a riveted helmet, a wine-red cloak with cream edging, an olive tunic and a stepped cross on the shield. The supplied `mounted_red_pike.glb` combines the horse, tack, rider and weapons into one mesh. Its head faces almost sideways, the eyes are indistinct and the far knee merges with the tunic. The spear disappears into the saddle.

Run `sh tools/assets/import-mounted-red-pike.sh "$HOME/Downloads/mounted_red_pike.glb"` from the repository root. The [importer](../../tools/assets/import-mounted-red-pike.mjs) checks SHA-256 `da9320f1711b732ee3436995eeb3b53d45b67792678638be70b524b41624d0d1`. It keeps the mounted torso, cloak, arms and hands. The [infantry Red Pike](../../public/assets/red-pike.glb) supplies the head, boots and leg wraps. The [shared fitting code](../../tools/assets/mounted-pike-fit.mjs) places the rider on the same seat, stirrups and grip points as Green Pike. The combined atlas includes the two source textures and small generated swatches for the cuff, clasp, knee and clothing repairs.

The [equipment fitter](../../tools/assets/mounted-pike-gear.mjs) preserves the painted cross and spearhead, straightens the shaft to 2.20 m and fits the 0.90 m shield to the left arm. At formation distance, the [detail generator](../../tools/assets/generate-imported-warrior-lods.mjs) gives the head and boots separate triangle budgets. The cross has explicit edges to keep the steps legible.

| Asset | Triangles including leader clasp | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/mounted-red-pike.glb) | 56,812 | Embedded color, material and normal maps |
| [Formation](../../public/assets/mounted-red-pike-low.glb) | 4,475 | Vertex colors and a 740-triangle shield |

In the [combined skirmish](http://127.0.0.1:5173/?mode=command&arena=combined-skirmish&size=24&renderer=webgl), run at **1×** until just past tick 26, pause and select **Inspect animal → Horse · hill-mount-1**. The Hill CPU mounts the rider. The [browser checks](../../tests/browser/mountedRedPike.spec.ts) verify both distances, rein alignment and the fitted infantry fallback. The [pose tests](../../tests/battlefield/mountedGreenPike.test.ts) cover both riders, including boot contact, recoil and spear travel, and sample the colors of the Red formation shield.

Compare the [concept and game](reference/mounted/mounted-red-pike-concept.png), [before and after](reference/mounted/mounted-red-pike-before-after.png), [portrait](reference/mounted/mounted-red-pike-portrait.png), [both sides](reference/mounted/mounted-red-pike-both-sides.png), [front and rear](reference/mounted/mounted-red-pike-front-rear.png) and [formation view](reference/mounted/mounted-red-pike-formation.png). The stills isolate the rider in Reed's tick-26 observation. For the [canter views](reference/mounted/mounted-red-pike-canter.png), the browser fixture gave Hill player controls to issue the normal mount and charge orders in that scenario.

## Draft harness

The [draft horse concept](../design/reference/mounted/draft-horse.png) shows the same bay wearing a fleece-lined collar, curved wooden hames, paired traces, backband, girth and breeching. The owner's `draft-horse.glb` combines these with the body in a single sculpt. Parts of the offside trace, shoulder, reins and girth run together. Keeping the corrected [bare horse](#bare-horse) preserves its proportions and planted hooves in all three roles.

Run `sh tools/assets/import-draft-horse.sh "$HOME/Downloads/draft-horse.glb"` from the repository root. The [importer](../../tools/assets/import-draft-horse.mjs) checks the source SHA-256 `0c8bd575dcf3e710619517781fe465aa28c86748619b09ce56969b4ffa0145ab`. It isolates the near iron ring and hanger, pairs the casting, and projects the original leather, wood and wool from the embedded color map. The [harness fit](../../tools/assets/draft-harness.mjs) uses the measured leather relief across the collar and rebuilds the straps around the shoulders, barrel and hindquarters. Both types of tack use the [same fitted bridle](../../tools/assets/tack-geometry.mjs).

| Asset | Additional triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/draft-harness.glb) | 12,246 | Embedded 1024 px color map |
| [Formation](../../public/assets/draft-harness-low.glb) | 1,944 | Simplified strap sections with vertex colors from the same material swatches |

Each asset adds one skinned `DraftHarness` mesh on the body's 16 joints. The head carries the bit and bridle, and the neck moves the upper collar and hames. The tug loops stay fixed to the barrel. In horse space the trace rings are at approximately (±0.290, 0.977, 0.498) m and the shaft centres at (±0.315, 0.940, 0.015) m. The [vehicle renderer](../../src/battlefield/vehicleVisuals.ts) fits the shafts to those loops while a visible, intact team is hitched. On both fitted vehicles, a second pair of rein segments connects the backband to the driver's hands.

Open the [cart drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=loaded&draft-layout=lane&renderer=webgl) or [carriage drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=carriage-v1&draft-load=loaded&draft-layout=lane&renderer=webgl). Choose **Inspect animal → draft-horse-1**. Use **Harness horse** and **1×** to hitch the vehicle, then enter X 0, Z −10 and choose **Issue move**. Designated draft horses keep their harness between hitches. The [asset and joint checks](../../tests/battlefield/draftHarness.test.ts), [shaft checks](../../tests/battlefield/vehicleShafts.test.ts) and [browser checks](../../tests/browser/draftHarness.spec.ts) cover both distances, vehicle alignment, role changes and failed loads.

Compare the [concept and in-game horse](reference/mounted/draft-horse-concept.png), [both sides](reference/mounted/draft-horse-both-sides.png) and [front](reference/mounted/draft-horse-front.png). The WebGL portraits hide the driver, vehicle and order markers to isolate the harness. The [hitched teams](reference/mounted/draft-horse-hitched.png) show the original harness fit with both procedural vehicles.

## Two-wheeled cart

Use the [revised empty cart](../design/reference/mounted/two-wheeled-cart-v2.png) for the timberwork, bench, iron bindings and footboard. Use the [hitched study](../design/reference/mounted/cart-team.png) for the driver's posture and the relationship between the shafts and harness.

Run `sh tools/assets/import-two-wheeled-cart.sh "$HOME/Downloads/two-wheeled-cart.glb"` from the repository root. The [importer](../../tools/assets/import-two-wheeled-cart.mjs) checks the owner's original single-view sculpt against SHA-256 `070f1554bd9aa640d020b44be8711c6657e6deab94273c93f55481564df8cae2`. Keep that file outside Git. Its 699,660 triangles form a single surface. The importer straightens the tapered bed and front boards, separates the moving parts and reuses the wood grain, bindings and ironwork from the embedded color map. The far wheel was missing a spoke and had a stray loop. Both wheels use the intact side, with the tyre made circular around its hub. The two shafts share the better-preserved end ring.

| Asset | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/two-wheeled-cart.glb) | 36,100 | Embedded 2048 px color map |
| [Formation](../../public/assets/two-wheeled-cart-low.glb) | 4,484 | Vertex colors sampled before welding the UV seams |

Each file has five rigid meshes in metres with Y up and +Z forward. `CartBody` carries a 0.59 m load floor, a bench at about 0.89 m and a footboard at 0.49 m. The 0.48 m radius wheels `Wheel.L` and `Wheel.R` rotate about local X at (±0.565, 0.48, −0.23) m. The hub pins project slightly past the tyre edges. The [vehicle profile](../../packages/simulation/src/vehicleProfiles.ts) still owns clearance and movement.

The [vehicle renderer](../../src/battlefield/vehicleVisuals.ts) places `Shaft.L` and `Shaft.R` at (±0.40, 0.48, 1.02) m. Local Z = 1 corresponds to the tug loop. The parked targets are (±0.36, 0.50, 2.55) m. The shafts are longer than in the standalone study to reach the draft horse at the simulated hitch spacing. An off-centre hitch can use a short extra timber section behind the horse. The original cart covers loading and failed requests. Cargo and damage still follow the observed vehicle.

The [cart and carriage driver](#cart-and-carriage-driver) has a dedicated seated rig for Reed's Norse kit. The driver's infantry appearance returns on release.

Open the [empty cart drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=empty&draft-layout=lane&renderer=webgl) and inspect **draft-horse-1**. Choose **Harness horse** and **1×**, then enter X 0, Z −10 and choose **Issue move**. Compare the [concept and in-game cart](reference/mounted/two-wheeled-cart-concept.png), [both sides](reference/mounted/two-wheeled-cart-both-sides.png), [front and rear](reference/mounted/two-wheeled-cart-front-rear.png), [hitched team](reference/mounted/two-wheeled-cart-hitched.png) and [team in motion](reference/mounted/two-wheeled-cart-motion.png). The parked captures hide the horse, driver and order markers. See the [inspection](reference/mounted/two-wheeled-cart-inspection.png) and [formation](reference/mounted/two-wheeled-cart-formation.png) comparisons for the previous and fitted models.

[Geometry checks](../../tests/battlefield/twoWheeledCart.test.ts) measure the rolling radius and supporting planks. [Shaft tests](../../tests/battlefield/vehicleShafts.test.ts), [driver checks](../../tests/battlefield/cartDriver.test.ts) and [WebGL tests](../../tests/browser/twoWheeledCart.spec.ts) exercise hitching, driving, unhitching, asset failure, camera changes and damage.

## Four-wheeled carriage

Use the [revised raised-canopy study](../design/reference/mounted/four-wheeled-carriage-v2.png) for the timber frame, arched linen, side openings and front step. The [hitched study](../design/reference/mounted/carriage-team.png) shows the scale of the roof against the horse and seated driver.

Run `sh tools/assets/import-four-wheeled-carriage.sh "$HOME/Downloads/four-wheeled-cart.glb"` from the repository root. The [importer](../../tools/assets/import-four-wheeled-carriage.mjs) verifies the 699,642-triangle source against SHA-256 `e519105aaf89a2dbd68dc079020e013f336b1f2eb43a9d8a1cd9ad9223f6c048`. Keep the original file outside Git.

The [rear comparison](reference/mounted/four-wheeled-carriage-repair.png) shows the original on the left and the repair on the right. The single-view sculpt had a bowed frame, a partial fifth wheel under the rear axle, a solid white protrusion behind the tailgate and blocked openings on the far side. The importer straightens the rails, levels the canopy and mirrors the intact half through the centre brace. It transfers linen from the side to the wood-textured rear curtain and uses the sound rear wheel as a circular pattern for all four wheels.

| Model | Triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/four-wheeled-carriage.glb) | 53,882 | Embedded 2048 px color map |
| [Formation](../../public/assets/four-wheeled-carriage-low.glb) | 7,136 | Vertex colors sampled before welding the UV seams |

Each file has seven rigid meshes in metres with Y up and +Z forward. `CarriageBody` carries a floor at 0.80 m, a bench at 1.19 m and a footboard at 0.79 m. The driver sits 0.30 m higher and 0.30 m farther forward than on the cart. The canopy reaches about 2.43 m. The [simulation profile](../../packages/simulation/src/vehicleProfiles.ts) retains its 1.65 m body height, 2.80 × 1.50 m footprint and 2.95 m hitch offset.

The 0.62 m radius wheels `Wheel.Front.L`, `Wheel.Front.R`, `Wheel.Rear.L` and `Wheel.Rear.R` turn around local X at (±0.679, 0.620, 0.553) m in front and (±0.679, 0.620, −0.806) m at the rear. `Shaft.L` and `Shaft.R` pivot at (±0.452, 0.641, 1.296) m. Their parked targets are (±0.38, 0.72, 2.90) m. Both vehicles use the [same loader](../../src/battlefield/vehicleVisuals.ts), with separate assets and a procedural fallback for each profile.

Open the [empty carriage drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=carriage-v1&draft-load=empty&draft-layout=lane&renderer=webgl) and inspect **draft-horse-1**. Choose **Harness horse** and **1×**, then enter X 0, Z −10 and choose **Issue move**. Compare the [concept and in-game carriage](reference/mounted/four-wheeled-carriage-concept.png), [both sides](reference/mounted/four-wheeled-carriage-both-sides.png), [front and rear](reference/mounted/four-wheeled-carriage-front-rear.png), [rear quarter](reference/mounted/four-wheeled-carriage-reverse.png), [hitched team](reference/mounted/four-wheeled-carriage-hitched.png) and [team in motion](reference/mounted/four-wheeled-carriage-motion.png). The [inspection](reference/mounted/four-wheeled-carriage-inspection.png) and [formation](reference/mounted/four-wheeled-carriage-formation.png) comparisons show the previous and fitted models.

The [geometry tests](../../tests/battlefield/twoWheeledCart.test.ts) check both models for clear rear openings, undercarriage clearance, rolling radius and driver support. The [WebGL tests](../../tests/browser/twoWheeledCart.spec.ts) cover both profiles, including all four carriage wheels in motion, harness alignment and fallback on failed requests.

## Cart and carriage driver

Use the [hitched cart study](../design/reference/mounted/cart-team.png) for the folded green cloak, woven tunic border and two-handed grip. The [revised cart](../design/reference/mounted/two-wheeled-cart-v2.png) sets the bench and footboard proportions. Check the same pose against the [carriage study](../design/reference/mounted/carriage-team.png) for clearance under the canopy.

Run `sh tools/assets/import-cart-driver.sh "$HOME/Downloads/full_two_wheel_cart.glb"` from the repository root. The [importer](../../tools/assets/import-cart-driver.mjs) checks the 699,888-triangle source against SHA-256 `391cde18ea68d482a72c8081b411025e8b715423cae3564e224ed48b61ecdf77`. Keep the original file outside Git.

The source combines driver, vehicle and horse into one mesh. A bent helmet flap joins the hair, a rein cuts through a sleeve and the boots merge with the footboard. The importer extracts the painted cloak and fits the [Green Pike](../../public/assets/green-pike.glb) head and boots to a rebuilt seated figure. The tunic drapes over bent knees, the wrapped shins sit above the footboard and the [fingers](../../tools/assets/cart-driver-hands.mjs) curl around two separate reins. The existing horse, harness and vehicles retain their independent movement.

| Asset | Triangles including leader clasp | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/cart-driver.glb) | 68,700 | Embedded 3072 × 2048 atlas |
| [Formation](../../public/assets/cart-driver-low.glb) | 4,421 | Vertex colors with separate detail budgets for the hands and face |

The [driver pose](../../src/battlefield/cartDriver.ts) places the same figure on both benches. A 2.4-second idle cycle follows battle time. The reins follow the hand joints through the cycle. Hill and Frankish drivers retain their faction rigs. Reed's Norse driver uses the standard seated pose while the fitted model loads or if it fails.

In the [cart drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=empty&draft-layout=lane&renderer=webgl) or [carriage drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=carriage-v1&draft-load=empty&draft-layout=lane&renderer=webgl), inspect **draft-horse-1**. Choose **Harness horse** and **1×**, then enter X 0, Z −10 and choose **Issue move**. The [pose checks](../../tests/battlefield/cartDriver.test.ts) cover grip and foot placement. The [browser checks](../../tests/browser/cartDriver.spec.ts) exercise both distances, release and fallback.

Compare the [driver study](reference/mounted/cart-driver-study.png), [full cart team](reference/mounted/cart-driver-concept.png), [previous and fitted driver](reference/mounted/cart-driver-before-after.png), [both sides](reference/mounted/cart-driver-both-sides.png), [front and rear](reference/mounted/cart-driver-front-rear.png), [carriage team](reference/mounted/cart-driver-carriage-concept.png), [formation distance](reference/mounted/cart-driver-formation.png) and [both vehicles in motion](reference/mounted/cart-driver-motion.png). The front view hides the horse to show the reins and footboard.

## Existing assets and playtests

- The stock horse, saddle, girth and draft collar are built in TypeScript. They cover loading and failed requests. Free horses stay bare. [Horse and tack source](../../src/battlefield/animalVisuals.ts)
- Mounted Green Pike and Red Pike have dedicated seated skins. Other riders use the existing warrior skins and mounted pose. The fitted infantry fallbacks include Green Pike at [inspection](../../public/assets/green-pike.glb) and [formation distance](../../public/assets/green-pike-low.glb) and Red Pike at [inspection](../../public/assets/red-pike.glb) and [formation distance](../../public/assets/red-pike-low.glb). [Rider pose source](../../src/battlefield/warriorPose.ts) · [Battlefield placement](../../src/battlefield/scene.ts)
- Draft transport uses the cart and carriage meshes. [Vehicle visual source](../../src/battlefield/vehicleVisuals.ts) · [Horse profile and dimensions](../../packages/simulation/src/animalProfiles.ts)
- Run the existing scenarios and capture each camera distance before replacing the art. [Mounted trial](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&renderer=webgl) · [Mounted Charge](http://127.0.0.1:5173/?mode=command&arena=mounted-charge&renderer=webgl) · [Mounted Ford](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&renderer=webgl) · [Mounted checkpoint](m5-mounted-checkpoint.md)

## Deliverables and acceptance

- Supply the editable horse and tack source, high- and low-detail GLBs, and the rider pose adjustments. Use meters, Y-up, +Z forward and a ground-level origin. Document the seat, rein, stirrup and draft attachment points and the source of each texture or reference used. [Asset conventions](graphics-asset-guide.md)
- Check the rider's seat, thighs, stirrups and rein hands through idle, turning, walk, trot, canter and mounted weapon poses. Keep the horse's hooves planted through the appropriate contact phases. Compare both factions and the free, ridden, unmounted and harnessed transitions at both camera distances.
- Fit the art to the authored clearances, mount association and gait timing. Keep terrain height, collision, combat reach and faction observation in the simulation. Check the original horse still appears when a fitted asset is unavailable. Verify pause, slow motion, restart and the existing mounted route and charge cases. [Mounted browser check](../../tests/browser/mountedHorses.spec.ts) · [Charge browser check](../../tests/browser/mountedCharge.spec.ts)

## Contact qualification

Matched rendered poses covered Reed and Hill at both detail levels. Eight poses per combination included idle, walk, trot, canter, two thrust variants, a turned block and hit recoil. The sampled boot clearance stayed within 15.4 mm of the stirrup tread and the fitted rein ends within 19.5 mm of the grip. In the actual browser fallback, the rein pivots separated from the hand by 16.0 mm for Reed and 54.4 mm for Hill. Both primary fallbacks now stay within the browser’s 5 mm grip tolerance. The Green swordsman substitute also holds the reins when both pike meshes fail, while its generic seated boots still miss the treads. [Pose checks](../../tests/battlefield/mountedGreenPike.test.ts) · [Reed browser checks](../../tests/browser/mountedGreenPike.spec.ts) · [Hill browser checks](../../tests/browser/mountedRedPike.spec.ts)

The cart and carriage each ran 600 moving ticks at both detail levels with an uphill approach and a turn on the 19% muddy grade. The deepest sole-center penetration fell from 14.9 cm to under 1 mm. Both draw shafts stayed within 1 mm of their tug loop centers throughout each run. A delayed fitted body settled the horse by 2.8 cm on the paused grade. The renderer refreshed the shafts on the same observed tick. The turning trots originally moved the planted left hind hoof 32 cm on the cart route and 41 cm on the carriage route. The fitted hooves now retain their ground points through each stance and choose a new touchdown as the horse turns. Measured drift stayed under 1 mm in 86 cart and 110 carriage turning stance samples per detail level. Both shafts stayed aligned and the closest sole was within 1.7 cm of the ground throughout the four runs. [Grade and delayed-load tests](../../tests/battlefield/draftContact.test.ts)

The horse rig shares stance state across both detail levels and keeps it when the same tick is rendered again during pause. It switches to walking steps when a horse turns without translating. A real mixed mounted-and-foot Form order produced 21 stationary yaw observations in Rapier. At each detail level, 40 continuing stance samples stayed within 1 mm. Walk and canter pose tests also cross the heading wrap, pause, stop and rewind. The lone rider in Mounted Approach accepts a Form order at its current position and retains the original heading. The mixed-group test exercises the observed yaw that drives stationary steps. [Stance and pivot tests](../../tests/battlefield/horseRig.test.ts)

### Playtest controls and ordinary moves

Open **Mounted Approach** for **Horse and rider**, or **Draft Transport** for **Horse and vehicle**. Both panels sit just below **Warband**. Use **Select rider** or **Select driver** if the current group lacks that role. A mount or harness order issued while paused shows that it is queued. Choose a battle speed to perform it.

The parked carriage had left the driver inside its infantry clearance at X 1.7 m, Z 10.4 m. The revised start is X 2.1 m, Z 10.4 m, within 3 m of both horse and carriage. X 4 m, Z 9 m now previews as open and the driver reaches it on foot. The parked carriage's footprint still blocks traversal. The cart start and both mounted approach replays match the prior exports, and recorded carriage scenarios retain their original spawn when replayed.

A lone mounted rider's route estimate uses the horse's clearance. The tested path to X 0 m, Z 0 m is open, and X 0 m, Z 15 m is too close to the arena edge for the horse. A mixed selection in Mounted Ford now gives the mounted group a normal move and retains the foot group's chosen facing. [Desktop browser tests](../../tests/browser/mountedPlaytestControls.spec.ts)

In CPU spectator mode, select Hill and its carriage team to see the harness status below **Warband**. Spectator controls remain read-only. The browser checks verify the Hill carriage seat and harness status and switching between CPU faction observations. [Carriage test](../../tests/browser/cartDriver.spec.ts), [spectator test](../../tests/browser/cpuSpectator.spec.ts).
