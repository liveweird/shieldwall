# Combined Wounds

Open **Combined Skirmish** with **24 actors** and **Standard orders**. In the player-versus-CPU setup, set **Wound effects** to **Wound response and fatalities**. Both settings use the existing roster and ordinary battlefield orders. **Standard combat** is the default.

## Play the measured opening

Use seed `150524`. While paused, select the Reed rider and use **Mount horse**. Select `reed-line-1` and issue Move to X 5, Z −6. Select `reed-bow-1` and issue **Shoot visible targets**. Return to `reed-line-1`, inspect `reed-line-3` and start the clock. Near tick 210, the defender's readiness panel shows the actual arrow puncture and three extra ticks of preparation for a new strike. At tick 236 the preparation penalty has cleared and the wound remains.

The 24-actor preset has 16 warriors, six animals and two vehicles. The original seed and command sequence give the same early battle observations across the two presets apart from the new condition fields. The mounted specialist completes the mount at tick 25. The wound timing comparison uses infantry. The infantry Move and bow Shoot execute at tick 1. The Reed puncture arrives at tick 206 and the first ground mark appears at tick 210. Later punctures incapacitate the same warrior at tick 292. Hill has its own separate wound interval and ground marks. Faction observations keep temporary responses, exact wounds, fatalities and ground marks private.

The full optional battle reached the time-limit draw at tick 3,600. It also produced a real melee response later in the fight. A separate controlled mixed-roster trial reuses the qualifying Critical Impact puncture and its matched nonfatal control. Both incapacitate at tick 11, and only the critical case records a fatality for the fighter’s faction. The fatal classification represents critical head trauma at the game condition level.

## Verification

Five focused authority cases cover real arrow and melee response, the established interruption timeline, ordinary specialist orders, fatal classification, faction privacy and the complete 24-actor replay. Both complete traces replayed byte for byte, and the earlier v1 and v3 controls stayed byte identical. The integrated browser case submits the ordinary orders, pauses at the actual wound response and checks that the penalty clears while the wound persists. Logs are under `test-results/l19-combined-wounds/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --combined-wounds wounds > combined-wounds.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < combined-wounds.json > combined-wounds-replayed.json
cmp combined-wounds.json combined-wounds-replayed.json
```
