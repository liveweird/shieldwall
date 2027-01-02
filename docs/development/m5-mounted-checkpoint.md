# S25 mounted combat checkpoint

The [mounted approach drill](http://127.0.0.1:5173/?mode=command&arena=mounted-horses) starts a rider beside a free horse. Issue **Mount horse** and let the battle clock advance. For the matched charge, enter X 0, Z −10, select **Charge**, then choose **Confirm charge destination**. Use **Issue move** for ordinary travel and **Dismount** to return to foot movement. **Approach layout** switches between an open lane and a solid barricade with room to detour.

The rider stays in a command group and the horse remains a separate animal. Mount and dismount orders reserve the pair, run on the battle clock and complete only after the eligibility or landing checks. Rider load and horse condition affect gait and stopping room. The battle checks the horse and rider separately during melee and arrow contact. The browser shows a seated rider, animated gaits and the owner's horse condition. [Design and calibration](../design/animals.md#s25-mounted-approach) · [Battle protocol](../architecture/battle-protocol.md#mounted-combat).

## Matched approaches

Both CLI runs use seed 77101. The mount order, submitted at tick 0, completes at tick 25. Charge begins at tick 31. Weapon contact first reaches the foot warrior's shield at tick 211 in the open approach and tick 330 after the barricade detour. The first wounds land at ticks 315 and 356, respectively. Both 600-tick traces replay byte-for-byte, including the final mount relationship, horse state and faction observations. The two archived S24 free-animal traces also replay byte-for-byte.

The loaded movement tests cover braking, limited turning, an angled detour and a continuous sweep that stops a running horse when the physical path is blocked. A mixed group routes its infantry through a gap while the horse stays on the near side and the group reports the outstanding movement. Separate tests exercise competing reservations, generated regroup sequences, loss of a rider, simultaneous hits that incapacitate a horse, and forced landing when a horse panics. The clock test checks identical traces after pause at 1×, 2× and 4×.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --mounted open
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --mounted barricaded
```

Qualification logs and generated traces are under `test-results/`. The initial drill uses a local player and standing foot opposition. Broader roster, combined-force and scale qualification belong to the M5 gate.

Containerized verification passed 622 tests in 82 files and built the production bundle. The full browser suite passed all 50 cases. The focused mounted check passed again after fitting the mounted controls to the sidebar. It exercised the real Worker and WebGL renderer, and the seated pose was inspected in native macOS Chrome.
