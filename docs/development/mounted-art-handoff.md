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

## Existing assets and playtests

- The stock horse, saddle and girth are built in TypeScript. The fitted body shares the existing tack wherever an association calls for it. [Horse and tack source](../../src/battlefield/animalVisuals.ts)
- The current rider uses the existing warrior skin and mounted pose. The relevant fallback body files are [Reed Norse inspection](../../public/assets/warrior-reed-high.glb), [Reed Norse formation](../../public/assets/warrior-reed-low.glb), [Hill Norse inspection](../../public/assets/warrior-hill-high.glb), and [Hill Norse formation](../../public/assets/warrior-hill-low.glb). [Rider pose source](../../src/battlefield/warriorPose.ts) · [Battlefield placement](../../src/battlefield/scene.ts)
- Draft transport uses the cart and carriage meshes. [Vehicle visual source](../../src/battlefield/vehicleVisuals.ts) · [Horse profile and dimensions](../../packages/simulation/src/animalProfiles.ts)
- Run the existing scenarios and capture each camera distance before replacing the art. [Mounted trial](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&renderer=webgl) · [Mounted Charge](http://127.0.0.1:5173/?mode=command&arena=mounted-charge&renderer=webgl) · [Mounted Ford](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&renderer=webgl) · [Mounted checkpoint](m5-mounted-checkpoint.md)

## Deliverables and acceptance

- Supply the editable horse and tack source, high- and low-detail GLBs, and the rider pose adjustments. Use meters, Y-up, +Z forward and a ground-level origin. Document the seat, rein, stirrup and draft attachment points and the source of each texture or reference used. [Asset conventions](graphics-asset-guide.md)
- Check the rider's seat, thighs, stirrups and rein hands through idle, turning, walk, trot, canter and mounted weapon poses. Keep the horse's hooves planted through the appropriate contact phases. Compare both factions and the free, ridden, unmounted and harnessed transitions at both camera distances.
- Fit the art to the authored clearances, mount association and gait timing. Keep terrain height, collision, combat reach and faction observation in the simulation. Check the original horse still appears when a fitted asset is unavailable. Verify pause, slow motion, restart and the existing mounted route and charge cases. [Mounted browser check](../../tests/browser/mountedHorses.spec.ts) · [Charge browser check](../../tests/browser/mountedCharge.spec.ts)
