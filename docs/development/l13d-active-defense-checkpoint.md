# L13d Active Defense checkpoint

Open [Active Defense](http://127.0.0.1:5173/?mode=command&arena=active-defense). Compare **Shield-side attack** and **Weapon-side attack**, then use **Defense actions** to compare timed reactions with the existing held shield. The encounter picker also includes each impaired arm and a crowded shield-side approach.

The shield-side control produced seven held blocks at the same fixed ticks as seven timely shield deflections. The weapon-side trial found three blade contacts out of seven incoming strikes. One at tick 114 intercepted a strike that wounded the defender in the held-shield comparison. Arm impairment prevented the corresponding active contact. These are game calibration results for one matched seed.

The simulation raises each defense after a perceived commitment and resolves a bounded contact window against the same strike path used for wounds and obstacles. A late start reaches that window after the strike. The shield uses its physical diameter around a moved center. The parry uses a short clearance-checked portion of the drawn weapon. The displayed defensive pose follows the authoritative setup, contact and recovery ticks.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --active-defense shield
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --active-defense weapon
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --active-defense weapon fixed
```

Qualification logs are under `test-results/l13d-*`.
