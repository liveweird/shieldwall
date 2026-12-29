# L13b Engagement Stances checkpoint

Open [Engagement Stances](http://127.0.0.1:5173/?mode=command&arena=engagement-stance) and choose a stance for the selected group. Run the frontal trial to see the shield stay in place under **Remain passive**. Compare the idle opponent, rear attack, screen, depleted bowman and bow-range encounters using **Encounter**.

The provisional default is **Attack when engaged**. In the frontal drill the Hill warrior winds up at tick 1. The Reed defender starts its response at tick 2 before a hit occurs. A passive defender physically blocks the strike at tick 9 and starts no attack. **Attack on sight** can engage an idle opponent or use a ready bow at distance. The rear attacker is visible to an ally in the matched trial, while the defender still holds its own frontage.

The stance order preserves the current group order and the physical formation. Both a withdrawal and a stance change can execute on the same tick. Explicit Engage and Shoot permit attacks for those orders. The depleted bowman responds with its carried sidearm. Shaken and routing warriors remain subject to morale.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --engagement-stance attack-when-engaged front
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --engagement-stance remain-passive front
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --engagement-stance attack-on-sight rear
```

Qualification logs are under `test-results/l13b-*`. [Automatic self-defense design](../design/shieldwall.md#automatic-self-defense)
