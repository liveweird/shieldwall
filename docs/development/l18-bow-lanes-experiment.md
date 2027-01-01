# Bow lane experiment

This experiment adds the isolated `l18-bow-commitment-v2` ruleset. It is available through the headless qualification runner. The World and Combat Playtest uses the existing optional Rally trial.

The CPU sometimes replaces an active Shoot order when the group's preferred target changes and an ally blocks the new lane. The original aimed shots can still have clear lanes. The experiment can hold the existing CPU Shoot while at least one original committed archer has a personally visible target, a usable lane and time to release. It keeps one deadline per active Shoot and caps the first hold at 80 ticks. A blocked or invalid member cannot extend the window or interrupt another valid original draw. An archer outside the retained cohort cannot begin a new draw during the hold. Normal threats and urgent orders retain priority.

The existing per-archer lane checks run at acquisition and again immediately before release. In the controlled test, a late ally crossing prevented the eighth archer from launching or spending ammunition while the other seven released. Visible terrain, remembered layouts and actual projectile contact continue to govern their existing parts of the simulation.

## Fixed-seed evidence

| Actors and seed | Releases, v1 to v2 | Observed body hits | Shield blocks | Arrow wounds | Outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| 80 / `13120` | 0 to 8 | 0 to 5 | 0 to 3 | 0 to 5 | Mutual-break draw, tick 2,394 to 2,342 |
| 24 / `13116` | 72 to 72 | 16 to 18 | 51 to 49 | 16 to 18 | Time-limit draw at tick 3,600 in both |

In the 80-warrior comparison all 136 orders received through tick 770 match. Eight Reed archers begin drawing at 742. At 771 their committed lanes are still clear, but one archer's newly preferred target is screened by two Reed infantry. V1 replaces Shoot with Move at 772. V2 holds the commitment long enough to finish the volley and executes Move at 812.

All 40 focused simulation cases passed. Both full v2 traces replay exactly, alongside three archived ordinary and v1 traces. The 200-warrior input parses and replays its opening. The initial CPU decision to issue Shoot remains as before. In the 24-warrior sample the later combat state changes while the outcome stays the same. The source branch is separate from the published game build.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --bow-lanes 80 13120 < /dev/null > bow-lanes.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < bow-lanes.json > bow-lanes-replayed.json
cmp bow-lanes.json bow-lanes-replayed.json
```

## Wider comparison

All 22 v2 traces replayed exactly across the 16 24-warrior and six 80-warrior seeds used in the v1 qualification. V2's 24-warrior sample produced 554 releases, 156 observed body hits and 152 arrow wounds. V1 produced 565 releases, 155 body hits and 153 arrow wounds. The observed friendly body hits rose from one to eight. Five of the six 80-warrior pairs had equivalent traces after comparing past build metadata and the trial's archer state. Seed `13120` accounts for every one of the eight 80-warrior releases. Neither 80-warrior version recorded a friendly body hit in this sample.

The `13121` probe reproduced the archived V2 trace byte for byte. Reed bowman two released toward the Hill rider at tick 1189 through a clear nominal lane. The dispersed arrow hit a stationary allied rider at 1193. The same projectile engine with the same origin and undispersed launch velocity missed the stationary ally. No retained cohort was active for that shot. The other new friendly hits were outside this single-impact probe. These results leave the experiment separate from the Playtest build. The comparison and probe are under `test-results/overnight-2027-01-01/bow-lanes-experiment/`.
