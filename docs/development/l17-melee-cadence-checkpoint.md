# L17 Melee Timing

[Melee Timing](http://127.0.0.1:5173/?mode=command&arena=melee-cadence) starts paused with two equally equipped eight-warrior shieldwalls in reach. Start the clock to watch the exchange. Pause and use **Inspect warrior** to see a combat phase and the tick of that warrior's latest observed strike. **Close inspection** and **Overlook** display the same observed pose. The **Attack timing** selector restarts the arena with varied or fixed timing and the same deployment.

The opt-in `l17-melee-cadence-v1` ruleset lets a ready foot warrior wait zero to five ticks after a legal opening, then adds zero to three ticks to the existing weapon and readiness wind-up. The battle seed, warrior identity and next attack sequence set both delays. They can coincide across warriors. A gap in legal eligibility restarts the same opening delay. The warrior still needs an eligible target, sufficient stamina and a legal strike arc when committing. Weapon reach, the committed aim, physical strike and same-tick damage resolution use the existing paths. Recovery retains the weapon and readiness duration, and the next attack receives its own timing. Mounted acquisition retains its existing canter timing.

Both camera views already consume each warrior's individual observed phase. The end of wind-up and start of recovery correspond to the same contact point in the pose clip. The timing trial changes when that point is reached on the authoritative clock. A continuing wind-up and the first visible frame of a resolved strike retain the attack pose if a nonfatal incoming hit overlaps. The hit reaction can follow while still recent, and incapacitation retains priority. Existing weapons, strike geometry and clip data are reused.

The live varied drill uses `l17-melee-cadence-v2`. A resolved recovery reports its existing start tick and a marker to the warrior's own faction. The renderer can keep the strike pose when an overlapping hit arrives in the first sampled recovery frame, including when fog or the bounded event history omits the outgoing event. Canceled wind-ups leave the marker absent, and visible enemy contacts retain the original projection. Use `--melee-cadence-v2 varied` to record the new observation stream or `--melee-cadence varied` for the archived v1 stream.

## Matched trials

Sixteen warriors, seed 170103, full starting stamina, matching spears and round shields. Both lines begin in the same authored positions with an Engage order.

| Timing | First commitments | First resolutions | Second commitments | Second resolutions |
| --- | --- | --- | --- | --- |
| Fixed | Tick 1, all 16 | Tick 11, all 16 | Tick 27, all 16 | Tick 37, all 16 |
| Varied | Ticks 1–6, all 16 | Ticks 11–18, all 16 | Ticks 28–38, all 16 | Ticks 38–50, all 16 |

Three warriors shared a first impact tick in the varied fixture, and four shared a second impact tick. In the Reed line for example, warriors 003 and 001 entered recovery from their first shield contacts at ticks 13 and 15. The live Worker phase, event and selected-pose diagnostics are checked across a paused camera change. The headless tests compare every exposed phase and same-tick strike event, and compare equal battle ticks at 1× and 4× through a pause.

## Repeat the headless trial

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --melee-cadence varied >test-results/l17-varied.json
docker compose run --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --melee-cadence fixed >test-results/l17-fixed.json
docker compose run --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay <test-results/l17-varied.json
```

Append `dense` to a variant for two 100-warrior single ranks over 150 ticks. In this workload fixed timing put all 200 first commitments on tick 1. Varied timing spread 200 first commitments over ticks 1–6 and scheduled first resolutions over ticks 11–19. The largest observed varied resolution tick had 37 across both sides. The fixed trace exposes only the newest 32 events per faction after the synchronous resolution burst because the existing observation histories are bounded. Over one Docker sample the 200-warrior simulation had median, p95 and maximum step times of 1.44, 4.92 and 18.55 ms fixed and 1.89, 3.99 and 6.14 ms varied. These are sample times for the authoritative step alone. They exclude client frame projection and rendering.

Measurements are in `test-results/l17-measure.ndjson`. Exact archived and new replays are recorded in `test-results/l17-legacy-replays.log` and `test-results/l17-exact-replays.log`. Focused simulation and browser logs are `test-results/l17-focused.log` and `test-results/l17-browser.log`.
