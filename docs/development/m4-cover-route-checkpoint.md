# CPU cover route trial

The trial compares a Hill formation approaching the same Reed infantry position around a building. The terrain, infantry, seed and orders at the start are shared. Reed archers begin in view of Hill, behind the building, or absent. The visible-archer control can also run under the prior Weather V2 ruleset.

The new cover-routing ruleset is dedicated to this trial. Existing replays retain the ruleset and AI behavior recorded in their traces. Plans use the faction's observed contacts and known map. Passage and combat still use the ordinary movement and combat systems.

## Results

The arena uses a low building in front of a 4 m shelf. Six Hill spearmen approach six Reed spearmen on the shelf. In the visible case, four Reed archers stand to the east. Hill can see the same infantry position at the start of all three cases. With the archers in view, the new policy chooses the screened west side. The original CPU uses the east side.

| Seed | CPU policy | Side | Clear of building | Distance traveled | Archer exposure | Arrow body hits | Wounds |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 130205 | Weather V2 | East | 529 ticks | 25.39 m | 2,918 | 3 | 3 |
| 130205 | Cover routing | West | 526 ticks | 25.58 m | 878 | 0 | 0 |
| 130206 | Weather V2 | East | 539 ticks | 26.28 m | 2,631 | 5 | 5 |
| 130206 | Cover routing | West | 527 ticks | 25.60 m | 884 | 0 | 1 |

Hidden and absent archers produced identical opening orders and the same east-side passage in both seeds. The hidden archers first appeared to Hill at tick 446. Their later visibility can affect subsequent decisions.

The route score uses nominal arrow lanes to samples along the formation's center. It adds 2.5 distance units per exposed unit of travel and requires a minimum reduction before choosing a detour. The centerline estimate is provisional. The measured exposure, arrow contacts and wounds above come from the simulated approaches.

## Reproduce the comparison

The report records the side that Hill used at the building midpoint, the tick it cleared the north face, and the distance the line's center traveled. Archer exposure counts visible Hill warriors once per tick when a conscious Reed archer has sight. Wounds and observable arrow body hits are counted until Hill clears the building or the battle ends. The report retains the CPU orders so the chosen waypoint can be checked against actual movement.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  scripts/qualification/coverRoutes.ts 130205 > cover-route-comparison.json

for archers in visible hidden absent; do
  docker compose run --rm -T tools pnpm --silent exec tsx \
    packages/simulation/src/headless.ts --cover-route "$archers" 130205 \
    > "cover-route-$archers.json"
  docker compose run --rm -T tools pnpm --silent exec tsx \
    packages/simulation/src/headless.ts --replay \
    < "cover-route-$archers.json" > "cover-route-$archers-replayed.json"
  cmp "cover-route-$archers.json" "cover-route-$archers-replayed.json"
done
```

Add `--baseline` after the seed to export the same trial under Weather V2. Replay that trace with the same `--replay` command.

## Verification

The four traces for each of seeds 130205 and 130206 replay byte for byte. The two archived Flanking Trial traces and six archived full-strength trials also replay exactly. The container suite passed 554 tests. Four Chromium checks passed against the production image, including the archer selector, the existing Flanking Trial and last-seen contact behavior. The commander-priority regression checks that a rally order replaces a committed screened move.
