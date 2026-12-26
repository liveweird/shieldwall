# Flanking Trial

Flanking Trial is a daylight skirmish against the Hill CPU. Each side fields eight spearmen and four archers. Reed starts with the same wounded warrior in both openings. Both approaches use the same arena, positions, equipment, weather and seed. [Play the drill on the local dev server](http://localhost:5173/?mode=command&arena=flanking-trial).

## Play the opening

Choose **Open ground** or **Sheltered route** under **Opening approach**, then issue the opening move while the battle is paused. The drill shows the first waypoint and the shared point for the next order. If Hill intercepts the line, use **Formation** to face the threat and **Engage nearby** to fight. Use **Overlook** to see how the two lanes meet, and **Close inspection** on a warrior to follow footing, spacing and wounds. Both views use Reed's contacts.

The tree trunk and building have solid footprints. Sight can also be obscured by the authored woodland around the tree. Arrows can pass through that foliage and still collide with the trunk, building or ground.

## Matched battles

The open waypoint is X −14, Z 12. The sheltered waypoint is X 14, Z 12. Both advances turn toward X 0, Z 12 after the opening. The east side rises by up to 0.8 m. Both matches use seed `130204` and the Weather V2 ruleset at 30 ticks per second.

| Measurement | Open ground | Sheltered route |
| --- | ---: | ---: |
| First waypoint reached | 321 ticks (10.70 s) | 364 ticks (12.13 s) |
| First melee contact with Reed wall | 494 ticks (16.47 s) | 484 ticks (16.13 s) |
| Opening Reed warrior-ticks visible to Hill | 3,360 | 2,999 |
| Arrows released by Hill in the opening | 16 | 8 |
| Observed opening arrow body hits on Reed wall | 3 | 0 |
| Observed opening arrow shield blocks on Reed wall | 15 | 0 |
| Outcome | Reed victory at tick 1,559 | Draw at the 2,250-tick limit |

The sheltered line curved south of the trunk on its opening advance, then ran along the building's north face. It reduced Hill's cumulative sight exposure by about 11 percent, even though Hill saw all eight spearmen at different points. The opening route took 43 ticks longer and the lines touched shields or bodies 10 ticks sooner. Hill intercepted the sheltered line near the building corner. These routes kept enough space for the opening ranks and did not trigger a single-file passage. A separate control showed that removing the authored leg wound let that warrior travel farther over the same first 90 ticks.

The Hill wall pursued the open march to the west. Against the sheltered march it passed the building's western side and turned onto the north face. Hill's archers also chose a shot in the controlled sight test only when the target was visible from their side of the building. This exercise verifies terrain routing and sight-gated actions from Hill's observation. Choosing a less exposed route when several are traversable remains part of S23. [Implementation backlog](../../tasks/todo.md).

## Reproduce the comparison

The driver uses the same rules in both runs. It sends Reed wall to its first waypoint on tick zero and orders it to the shared point on tick 420. When the wall arrives or observes an incoming melee strike, the driver issues a regular formation order to restore the line's bearing. It waits for the formation to finish before issuing Engage. Both Reed lines landed an observed melee strike. The driver resolves the live group revision before each order, so casualties and morale changes can update the group's membership.

The report counts currently visible Reed wall warriors in Hill's observation once per tick from tick 1 through tick 420. A warrior visible for 10 ticks adds 10 to that count. Last-seen markers add nothing. First melee contact means the first observed hit or shield block involving a Reed spearman. Body hits and shield blocks come from Reed's view and are deduplicated by event ID. The report attributes a body hit to Hill when Reed also observed the same arrow's release and knew its shooter. Hill's releases are counted from Hill's view.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  scripts/qualification/flanking.ts > flanking-comparison.json

for approach in open sheltered; do
  docker compose run --rm -T tools pnpm --silent exec tsx \
    packages/simulation/src/headless.ts --flanking-trial "$approach" > "flanking-$approach.json"
  docker compose run --rm -T tools pnpm --silent exec tsx \
    packages/simulation/src/headless.ts --replay \
    < "flanking-$approach.json" > "flanking-$approach-replayed.json"
  cmp "flanking-$approach.json" "flanking-$approach-replayed.json"
done
```

## Verification

Both flanking traces and all four archived Ridge and Fence traces replayed byte for byte. The container suite passed 549 tests. Seven Chromium checks passed against the production image, including movement, both camera scales, and the existing ridge and woodland sight drill. Overlook and Close inspection both displayed the 24 warriors Reed could see at tick zero. The separate sight drill checked hidden and last-seen contacts while changing the camera.
