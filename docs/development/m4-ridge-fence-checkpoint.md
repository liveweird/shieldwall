# Ridge and Fence tactical drill

Ridge and Fence is a 12-versus-12 daylight skirmish against the Hill CPU. Reed's spear line starts on uneven ground above Hill's approach. Reed's four archers start behind a low solid timber fence on a separate lane. The arena uses the existing Weather V2 ruleset, seed `130202`, and a 75-second battle limit. [Play the drill on the local dev server](http://localhost:5173/?mode=command&arena=ridge-fence).

## Play the opening

Choose **Reed line** while paused. Each version restarts the scenario at tick zero with the same terrain, opponents and seed.

| Opening | Reed wall |
| --- | --- |
| Intact shieldwall | Eight spearmen in a braced line. |
| Wounded shieldwall | Eight spearmen in the same positions. `reed-wall-2` starts with a wounded shield arm and leg. |
| Gap | Seven braced spearmen in their original positions. The absent `reed-wall-2` leaves a front-rank gap. |

Use **Overlook** to read the ridge, alternate approaches and the fence. Select a wall warrior and use **Close inspection** to see ground elevation and shield stance. In the gap opening, unfold **Formation**, choose **Shieldwall**, and issue **Form formation** with seven files facing 180°. Advance the clock to watch the surviving warriors move into their new positions. The reserve starts with **Shoot visible targets**. Use **Engage nearby** on Reed wall to let it fight from its position, or choose another approach with the ordinary move and route preview controls.

For a different opening, move the intact Reed wall forward to X −4, Z 4 while the reserve shoots from behind the fence. In the fixed-seed trial, an Engage order issued to the wall at tick 80 led to a Reed victory at tick 1,344.

The 0.9 m fence uses the same dimensions for rendering, movement, sight and projectile contact. Hill's wall approaches across the ridge. At the opening, Reed sees Hill's four archers and one wall warrior through individual sight. Camera movement during pause preserves those contacts.

## Matched trials

- The wounded version preserves the rest of the starting condition and positions. The arm and leg wounds reduce effective shield coverage and movement readiness. The gap opening keeps every survivor's position and guard through the scenario's authored formation spacing. A separate casualty trial advances bleeding until a warrior falls. The same incoming path intersects that warrior's shield in the intact control and passes through the vacancy in the depleted line. A new formation order in the gap opening takes multiple fixed ticks to settle.
- At X −4, reversing the same seeded spear engagement between Z −6 and Z −4 changes the angle across a 0.753 m rise. The uphill attacker lands one of three strikes and the downhill attacker lands three. Both trials use the same weapon and starting condition, with a stationary target facing away to isolate elevation and strike geometry in this comparison.
- The same low arrow hits an archer when the fence is removed and hits the fence when it is present. In the full match, Hill projectiles also hit the face of the fence. In a separate run with the CPU assigned to Reed, the reserve chooses Shoot and releases from behind the usual fence. A taller screen hides the opening contacts and the CPU holds the reserve on its first decision.

## Exact replays

The standard headless opening orders Reed wall to Engage and Reed reserve to Shoot. The fixed opening is a control for comparison. Hill broke Reed in all three runs.

| Opening | Hill victory tick | Executed Hill orders | Reed arrows released in retained history |
| --- | ---: | ---: | ---: |
| Intact shieldwall | 1,167 | 6 | 34 |
| Wounded shieldwall | 1,167 | 8 | 34 |
| Gap | 1,043 | 8 | 32 |

Export and replay any of the three variants with the containerized runner. Use `wounded` or `gap` in the same command to select the other openings.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ridge-fence intact > ridge-fence-intact.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay < ridge-fence-intact.json > ridge-fence-replayed.json
cmp ridge-fence-intact.json ridge-fence-replayed.json
```

## Verification

Container verification passed 542 tests, including 12 for Ridge and Fence. The three line openings and the winning crest opening replayed byte for byte. All six archived Preview 12 full-strength fixtures also replayed byte for byte with the authored-spacing contract in place.

The production Chromium smoke rendered 17 visible warriors at both overview and close archer inspection without advancing the paused battle. Five focused browser tests passed across Ridge and Fence, shieldwall orders and the surrounding terrain drills. They exercise the line selector, wound inspection and physical reformation through the regular Worker.

The broader S23 terrain trials still include isolated trees and building corners. Acoustic cover and mounted barriers belong to L05 and S25. [Implementation backlog](../../tasks/todo.md).
