# L13h Weapon Loss checkpoint

Open [Weapon Loss](http://127.0.0.1:5173/?mode=command&arena=weapon-loss). Inspect the selected Reed warrior and use **Drop weapon**. Advance the clock to release the spear. The spare sword takes its place, and the ground list and battlefield show the released spear. Compare release with an empty hand, the post that constrains placement, and the impaired-grip encounter.

The deliberate drop executes at tick 1. Its identifier persists while the weapon lies on the ground, and resubmitting the command returns the same outcome. The post trial places the weapon at the warrior's feet. An injury during the matched impaired-grip fight releases the spear at tick 30 while the warrior remains conscious.

The lost weapon's mass is removed from the carrier. A release interrupts a committed strike from that weapon. Each faction sees field items at positions it can currently observe. Falling incapacitated releases carried weapons through the same transition.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --weapon-loss spare
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --weapon-loss grip
```

Qualification logs are under `test-results/l13h-*`.
