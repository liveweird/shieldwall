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

The [close view](reference/mounted/bare-horse-portrait.png) shows the face and coat. The [mounted canter](reference/mounted/bare-horse-canter.png) shows the rider on the new body with the provisional saddle. The stepping test measures hoof placement on a straight, level path. Turning and uneven ground still need visual qualification with the riding and draft gear.

## Riding tack

The [riding horse concept](../design/reference/mounted/riding-horse.png) shows an ochre pad, carved leather saddle, girth, stirrups, bridle and loose reins. The owner's single-view `saddled_horse.glb` supplied one continuous mesh. It had a twisted seat, one stirrup and a rein embedded in the far shoulder. Keeping the corrected bare horse underneath the separate equipment preserves the same gait and proportions through mounting and dismounting.

Run `sh tools/assets/import-saddled-horse.sh "$HOME/Downloads/saddled_horse.glb"` from the repository root. The [importer](../../tools/assets/import-saddled-horse.mjs) checks the source SHA-256 `d9d38d2bf894359e0dbf2386a5f8be35f7be2b3372ffcb850907b70111dc1bd3`. It extracts and mirrors the intact iron. The [surface projection](../../tools/assets/riding-surface.mjs) measures saddle depth around the barrel and transfers the original leather and wool from the embedded color map. The [fit](../../tools/assets/riding-tack.mjs) straightens the seat, mirrors the intact skirt, and rebuilds the straps, buckles and rings around the fitted body. The stitched leather uses the saddle's grain.

| Asset | Additional triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/riding-tack.glb) | 15,876 | Embedded 1024 px color map |
| [Formation](../../public/assets/riding-tack-low.glb) | 1,488 | Vertex colors sampled from the inspection model |

Each file adds one skinned `RidingTack` mesh. Its first 16 joints share the horse's bind pose. The head drives the bridle and bit. Four additional joints turn and advance the two irons, gather the rein ends toward the shield hand, and lift the far rein over the mane. The [rider pose](../../src/battlefield/warriorRig.ts) uses calibrated thigh, shin and boot rotations. Cart and carriage drivers keep their previous seated pose.

| Landmark in horse space (metres) | X | Y | Z |
| --- | ---: | ---: | ---: |
| Seated hips | 0 | 1.410 | 0 |
| Hanging iron tread | ±0.303 | 0.665 | −0.050 |
| Occupied iron tread | ±0.340 | 0.665 | 0.145 |
| Loose rein ends | 0 | 1.355 | 0.124 |
| Gathered rein ends | −0.216 | 1.455 | 0.339 |

In the [mounted approach drill](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl), choose **Inspect animal → reed-mount-1** to view the unoccupied saddle. Use **Mount horse** and **1×** to seat the rider. The [asset and attachment tests](../../tests/battlefield/ridingTack.test.ts), [boot checks](../../tests/battlefield/warriorRig.test.ts) and [browser checks](../../tests/browser/ridingTack.spec.ts) cover the fitted equipment. The rein endpoint is a fixed grip target. Hand contact in every attack and turn still needs visual qualification.

The [concept comparison](reference/mounted/riding-horse-concept.png) shows the darker coat under battlefield lighting and the shorter drop of the empty reins. Compare the hanging irons from [both sides](reference/mounted/riding-horse-both-sides.png) and [the front](reference/mounted/riding-horse-front.png), then check the occupied treads [with Green Pike seated](reference/mounted/riding-horse-seated.png) and [at a canter](reference/mounted/riding-horse-canter.png). The WebGL captures hide order markers and the nearby standing rider for clarity.

## Draft harness

The [draft horse concept](../design/reference/mounted/draft-horse.png) shows the same bay wearing a fleece-lined collar, curved wooden hames, paired traces, backband, girth and breeching. The owner's `draft-horse.glb` combines these with the body in a single sculpt. Parts of the offside trace, shoulder, reins and girth run together. Keeping the corrected [bare horse](#bare-horse) preserves its proportions and planted hooves in all three roles.

Run `sh tools/assets/import-draft-horse.sh "$HOME/Downloads/draft-horse.glb"` from the repository root. The [importer](../../tools/assets/import-draft-horse.mjs) checks the source SHA-256 `0c8bd575dcf3e710619517781fe465aa28c86748619b09ce56969b4ffa0145ab`. It isolates the near iron ring and hanger, pairs the casting, and projects the original leather, wood and wool from the embedded color map. The [harness fit](../../tools/assets/draft-harness.mjs) uses the measured leather relief across the collar and rebuilds the straps around the shoulders, barrel and hindquarters. Both types of tack use the [same fitted bridle](../../tools/assets/tack-geometry.mjs).

| Asset | Additional triangles | Surface |
| --- | ---: | --- |
| [Inspection](../../public/assets/draft-harness.glb) | 12,246 | Embedded 1024 px color map |
| [Formation](../../public/assets/draft-harness-low.glb) | 1,944 | Simplified strap sections with vertex colors from the same material swatches |

Each asset adds one skinned `DraftHarness` mesh on the body's 16 joints. The head carries the bit and bridle, and the neck moves the upper collar and hames. The tug loops stay fixed to the barrel. In horse space the trace rings are at approximately (±0.290, 0.977, 0.498) m and the shaft centres at (±0.315, 0.940, 0.015) m. The [vehicle renderer](../../src/battlefield/vehicleVisuals.ts) fits the shafts to those loops while a visible, intact team is hitched. The driver's pose and vehicle bodies remain provisional. The reins stay gathered at the backband, including while hauling.

Open the [cart drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=loaded&draft-layout=lane&renderer=webgl) or [carriage drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport&draft-profile=carriage-v1&draft-load=loaded&draft-layout=lane&renderer=webgl). Choose **Inspect animal → draft-horse-1**. Use **Harness horse** and **1×** to hitch the vehicle, then **Drive to marker**. Designated draft horses keep their harness between hitches. The [asset and joint checks](../../tests/battlefield/draftHarness.test.ts), [shaft checks](../../tests/battlefield/vehicleShafts.test.ts) and [browser checks](../../tests/browser/draftHarness.spec.ts) cover both distances, vehicle alignment, role changes and failed loads.

Compare the [concept and in-game horse](reference/mounted/draft-horse-concept.png), [both sides](reference/mounted/draft-horse-both-sides.png) and [front](reference/mounted/draft-horse-front.png). The WebGL portraits hide the driver, vehicle and order markers to isolate the harness. The [hitched teams](reference/mounted/draft-horse-hitched.png) show the fit with the current cart and carriage.

## Existing assets and playtests

- The stock horse, saddle, girth and draft collar are built in TypeScript. They cover loading and failed requests. Free horses stay bare. [Horse and tack source](../../src/battlefield/animalVisuals.ts)
- The current rider uses the existing warrior skin and mounted pose. The relevant fallback body files are [Reed Norse inspection](../../public/assets/warrior-reed-high.glb), [Reed Norse formation](../../public/assets/warrior-reed-low.glb), [Hill Norse inspection](../../public/assets/warrior-hill-high.glb), and [Hill Norse formation](../../public/assets/warrior-hill-low.glb). [Rider pose source](../../src/battlefield/warriorPose.ts) · [Battlefield placement](../../src/battlefield/scene.ts)
- Draft transport uses the cart and carriage meshes. [Vehicle visual source](../../src/battlefield/vehicleVisuals.ts) · [Horse profile and dimensions](../../packages/simulation/src/animalProfiles.ts)
- Run the existing scenarios and capture each camera distance before replacing the art. [Mounted trial](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&renderer=webgl) · [Mounted Charge](http://127.0.0.1:5173/?mode=command&arena=mounted-charge&renderer=webgl) · [Mounted Ford](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&renderer=webgl) · [Mounted checkpoint](m5-mounted-checkpoint.md)

## Deliverables and acceptance

- Supply the editable horse and tack source, high- and low-detail GLBs, and the rider pose adjustments. Use meters, Y-up, +Z forward and a ground-level origin. Document the seat, rein, stirrup and draft attachment points and the source of each texture or reference used. [Asset conventions](graphics-asset-guide.md)
- Check the rider's seat, thighs, stirrups and rein hands through idle, turning, walk, trot, canter and mounted weapon poses. Keep the horse's hooves planted through the appropriate contact phases. Compare both factions and the free, ridden, unmounted and harnessed transitions at both camera distances.
- Fit the art to the authored clearances, mount association and gait timing. Keep terrain height, collision, combat reach and faction observation in the simulation. Check the original horse still appears when a fitted asset is unavailable. Verify pause, slow motion, restart and the existing mounted route and charge cases. [Mounted browser check](../../tests/browser/mountedHorses.spec.ts) · [Charge browser check](../../tests/browser/mountedCharge.spec.ts)
