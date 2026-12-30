# Mounted horse, rider and tack art brief

Build a compact Norse-period riding horse, seated rider pose, saddle, girth, bridle and reins as a coordinated set. Give the horse a readable silhouette at formation distance and defined anatomy, coat, mane and tack at inspection distance. Use the same horse body for free, ridden and draft roles. Fit a separate draft harness for carts and carriages. The initial horse scale is 1.32 m at the withers with a torso about 1.39 m long. [Animal dimensions and animation design](../design/animals.md)

## Existing assets and playtests

- The horse and its tack are built in TypeScript. The source includes the head, mane, legs, gait rig, saddle and girth. [Horse and tack source](../../src/battlefield/animalVisuals.ts)
- The current rider uses the existing warrior skin and mounted pose. The relevant fallback body files are [Reed Norse inspection](../../public/assets/warrior-reed-high.glb), [Reed Norse formation](../../public/assets/warrior-reed-low.glb), [Hill Norse inspection](../../public/assets/warrior-hill-high.glb), and [Hill Norse formation](../../public/assets/warrior-hill-low.glb). [Rider pose source](../../src/battlefield/warriorPose.ts) · [Battlefield placement](../../src/battlefield/scene.ts)
- Draft transport uses the cart and carriage meshes. [Vehicle visual source](../../src/battlefield/vehicleVisuals.ts) · [Horse profile and dimensions](../../packages/simulation/src/animalProfiles.ts)
- Run the existing scenarios and capture each camera distance before replacing the art. [Mounted trial](http://127.0.0.1:5173/?mode=command&arena=mounted-horses&renderer=webgl) · [Mounted Charge](http://127.0.0.1:5173/?mode=command&arena=mounted-charge&renderer=webgl) · [Mounted Ford](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&renderer=webgl) · [Mounted checkpoint](m5-mounted-checkpoint.md)

## Deliverables and acceptance

- Supply the editable horse and tack source, high- and low-detail GLBs, and the rider pose adjustments. Use meters, Y-up, +Z forward and a ground-level origin. Document the seat, rein, stirrup and draft attachment points and the source of each texture or reference used. [Asset conventions](graphics-asset-guide.md)
- Check the rider's seat, thighs, stirrups and rein hands through idle, turning, walk, trot, canter and mounted weapon poses. Keep the horse's hooves planted through the appropriate contact phases. Compare both factions and the free, ridden, unmounted and harnessed transitions at both camera distances.
- Fit the art to the authored clearances, mount association and gait timing. Keep terrain height, collision, combat reach and faction observation in the simulation. Check the original horse still appears when a fitted asset is unavailable. Verify pause, slow motion, restart and the existing mounted route and charge cases. [Mounted browser check](../../tests/browser/mountedHorses.spec.ts) · [Charge browser check](../../tests/browser/mountedCharge.spec.ts)
