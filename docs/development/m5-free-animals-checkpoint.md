# S24 free animals checkpoint

The [yard drill](http://127.0.0.1:5173/?mode=command&arena=free-animals) has two human observers, a trotting horse, a walking dog, a sight screen and a narrow gate. Move the Reed observer to reveal different sightlines. Use **Inspect animal** to look closely at a current contact. The [fire exercise](http://127.0.0.1:5173/?mode=command&arena=free-animals&animal-drill=hazard) starts the horse near a timed fire to show flight, injury and recovery of composure.

## Simulation and projection

- `m5-free-animals-v1` gives neutral animals stable identities, species-specific bodies, gaits, condition and sight. The first horse and dog use provisional conservative circular clearances of 1.22 m and 0.58 m, based on their whole-body envelopes. Grounded cylinder sweeps check static geometry and the terrain profile checks surface, grade and water traversal. [Design and calibration](../design/animals.md).
- Infantry moves first against animal start positions. Animals move in stable ID order against all start positions and accepted sweeps. Human command groups reference the warrior collection. Felt heat, visible flame, injury and fear can change an animal's subsequent actions.
- The sight screen freezes the animal's public pose, activity and observation tick until the faction sees it again. The renderer removes its live meshes and shadow casters, leaves a distinct memory marker and offers inspection for current contacts. Restart clears the previous scene and contact memory. The two species use their published dimensions for the first stylized rigs.
- `ReplayTrace.finalAnimals` includes the private condition and behaviour state. Existing uses of the version 1 contract keep their prior shapes. The public view contains contact data from human observers. [Battle protocol](../architecture/battle-protocol.md#free-animals).

## Qualification fixtures

The level-lane tests measure the two species' walk and trot over ten simulated seconds. The constrained-crossing test uses the same 1.7 m gate for both footprints. Browser and session tests cover hidden initialization, last-seen memory, reacquisition and reset. The fire regressions check that a rejected movement cannot add path exposure, an exposed animal can flee and retain injury, and a stable threat retains its escape route. A neutral body also obstructs the human observer's march without joining its group or publishing hidden state.

Containerized `pnpm verify` passed all 602 tests in 79 files and built the production bundle. Both animal drill traces and the six archived M4 100-versus-100 traces replayed byte-for-byte. At tick 900 in the fire drill, the horse has returned to rest after flight, with full stamina and a persistent injury fraction of 0.148. Its unlit control stays uninjured. The equal-tick checks exercise 1×, 2× and 4×.

The 24-, 80- and 200-actor workloads use the same fixed-tick rules and hold the human observers while the animals roam. The figures below are from Linux arm64 containers on the reference Mac. Each case measured 240 ticks after warm-up, with a Reed observation following each tick.

| Combined actors | Animals | Tick p95 | Observation p95 |
| ---: | ---: | ---: | ---: |
| 24 | 4 | 0.551 ms | 0.733 ms |
| 80 | 16 | 1.174 ms | 0.936 ms |
| 200 | 40 | 2.516 ms | 1.297 ms |

All 60 animals moved in the measured workloads. The reference Mac Chrome production preview used the four-actor training arena. Both renderers passed the close-up, last-seen and fire-drill smoke checks with no page errors. At 4× in the yard, the 90 sampled frame intervals measured 8.5 ms p95 on WebGPU and 8.4 ms p95 on WebGL 2. The mixed population table measures headless simulation and observation costs.

The rig check transforms the actual mesh vertices through two seconds each of rest, walk, trot, fleeing and the incapacitated pose. The horse reaches a radius of 1.197 m within its 1.22 m clearance. The dog reaches 0.559 m within its 0.58 m clearance. The level-lane check holds the resting and folded poses to within 3.5 cm of the surface, and checks for clipping during locomotion. Both resting rigs reach the ground within floating-point precision. Removing each contact clears its meshes and shadow casters. The focused browser regression exercises the real Worker and the observation-driven renderer.

```sh
docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/freeAnimals.ts
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/freeAnimalRig.ts
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --free-animals
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --free-animals-hazard
```

For native browser inspection, open the yard in the existing Mac Chrome, select each species with **Inspect animal**, then return to **Overlook**. Advance at 4× and watch for the horse to pass behind the screen and reacquire. Open the fire exercise from the yard and repeat with `&renderer=webgl` appended to each drill URL for the WebGL 2 comparison.

The local run logs, reports and captures are in `test-results/qualification/s24-free-animals/`. Follow-on training, handling and command eligibility belong to S27. S25 builds mounted movement and rider and mount associations on the separate animal identities and condition.
