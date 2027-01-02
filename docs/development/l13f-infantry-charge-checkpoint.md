# L13f Charge Trial

Open **Scenarios → Charge Trial** in the [command preview](/?mode=command&arena=infantry-charge).
Choose an **Approach** and enter X 0, Z −0.75. Select **Charge**, choose **Confirm charge destination**, then run the clock. In the walk-in variant, choose **Issue move** and use **Engage nearby** after arrival. In the interrupted variant, select **Hold position** while the warrior is approaching. The same Worker controls movement, attack commitment and recovery.

The trial uses a new infantry ruleset and the existing Move charge style. Only legal, accepted
sweeps build acceleration. Terrain determines traversed distance and effort. A sharp turn discards
the old run-up, and a stopped step, replacement order, or completed strike spends the attempt.
The start debits stamina. Moving under charge uses extra effort, and recovery temporarily slows
movement and delays the next attack. A fresh command can charge again after recovery. The
charge state is available only to the owning faction.

Only a valid forward weapon hit on a body can receive the bounded severity contribution. The
calculation uses the actual accepted speed on the impact tick, provisional body mass plus
resolved gear, and the warrior's readiness from the condition model. Prepared shields and
physical obstructions resolve before the contribution is considered. Stagger remains outside
this slice. Mounted charge behaviour remains on its existing ruleset.

## Matched trials

The same seed, game equipment, and starting lane are used for each variant. Stamina, footing,
and the listed interventions are the inputs under comparison. The screen variant places the
defender behind a low solid screen with clearance. Severity contributions are additive game
values before the final wound cap.

| Variant | First contact | Speed at charged body contact | Charge contribution |
| --- | --- | ---: | ---: |
| Walk-in | Ordinary body hit | — | 0 |
| Rested charge | Body hit at tick 50 | 3.09 m/s | 0.151 |
| Fatigued charge | Body hit at tick 68 | 2.02 m/s | 0.026 |
| Muddy lane | Body hit at tick 65 | 2.20 m/s | 0.057 |
| Occupied lane | Stops after 2.09 m of build-up, then later hits at ordinary pace | — | 0 |
| Interrupted approach | Hold executes at tick 45 during wind-up | — | 0 |
| Prepared shield | Shield block | — | 0 |
| Low screen | Obstructed weapon | — | 0 |

The simulation suite checks actual speed against legal movement, verifies two-file cohesion,
checks load and readiness separately at the same speed, and replays the matched traces exactly.
The browser test issues the actual Worker command and checks commitment, body-contact telemetry,
recovery and the matched layout picker. The shared ground Charge case reproduced the rested 3.09 m/s body hit and the low screen’s weapon obstruction.

```sh
docker compose run --build --rm -T tools pnpm test tests/simulation/infantryCharge.test.ts
docker compose run --build --rm -T browser pnpm test:browser tests/browser/infantryCharge.spec.ts
docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --infantry-charge rested
```

Other headless variants are `walk-in`, `fatigued`, `blocked`, `interrupted`, `prepared`, `mud`
and `screen`.
