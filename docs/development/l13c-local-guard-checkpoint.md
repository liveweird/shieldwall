# L13c Guard Trial checkpoint

Guard Trial uses the opt-in `l13-local-guard-v1` ruleset. It retains the engagement stance rules and uses the existing warrior heading and shield geometry. A stationary shield bearer can turn toward a personally visible close threat while holding or engaging. Passive Hold, movement, withdrawal, formation changes and a committed strike retain their existing authority.

The turn is limited to 7.5° per tick. The provisional threat range is 2.6 m. A braced warrior holds their heading when the nearest threat is within 36°. A turn farther from the shieldwall heading can break the brace and move the physical shield disc away from the original frontal intercept.

A nearby ally can warn a warrior about a threat the ally sees. The report uses the ally's sampled contact and requires a clear local path over at most 2.1 m. The defender can begin turning after six ticks, and an unrefreshed sample expires after 18 ticks. The simulation only relays personal sightings. The warning creates no faction contact and cannot initiate an attack through the existing engagement stance rules.

## Matched trials

Each drill starts paused in [Guard Trial](http://127.0.0.1:5173/?mode=command&arena=guard-trial). The Guard inspection panel reads observed heading and brace directly. Select a layout, then advance at 1×. The front and rear controls leave the main defender facing 0°. The side cases turn the main defender to about 87° and remove the frontal brace. An actual frontal segment intersects that defender's shield before the turn and misses it after the turn.

| Layout | Main defender at tick 90 | Shieldwall brace |
| --- | ---: | --- |
| Front, lone defender | 0° | Braced |
| Side, lone defender | 87° | Unbraced |
| Rear, lone defender | 0° | Braced |
| Front, shield line | 0° | Braced |
| Side, shield line | 87° | Unbraced |
| Rear, shield line | 0° | Braced |
| Rear, ally warning | 180° | Unbraced |

In the side line, the left warrior stays braced at 0° while the main defender and right warrior turn toward the flank. In the warned rear trial, the left warrior maintains the frontage and the right watcher stays braced toward the rear. The main defender first turns at tick 7. A screen between the watcher and the main defender prevents the warning even when the watcher sees the enemy. A separate moving rear approach leaves the lone defender's heading at 0°.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --guard-trial rear-warning </dev/null
```

All seven matched drills pass exact replay. The prior frontal engagement-stance trace matches the committed baseline byte for byte. The focused container tests record the bounds, local relay, shield intersection, passive Hold, Move, withdrawal and committed strike behavior. See `test-results/l13c-guard-focused.log` and `test-results/l13c-guard-trials.ndjson`. Scale and native GPU pacing remain separate qualification.
