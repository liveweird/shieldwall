# M3 — ranged weapon checkpoint

Date 2026-12-24. S16 introduces `m3-ranged-v1` with Norse self bows, finite quivers and authoritative swept arrow flight.

## Playtest

Open the [archery drill](http://localhost:5173/?mode=command&arena=ranged). Reed has four bow-equipped warriors with three arrows each. Hill holds a six-warrior shieldwall across the field. Select Reed archers, issue Shoot visible targets, and resume the battle. The warriors first switch to their bows, then draw, aim, release and recover. Inspect an individual archer for its mode, phase, control, arrow count and carried mass. The group count and observed arrow impacts are displayed in the combat log.

Use Close inspection while drawing, and pause or use the accelerated clock during flight. The scene presents the original bow and quiver geometry, stowed sidearm and rear shield, observed arrow shafts and contact markers. Hold interrupts preparation; a released arrow continues along its physical path. When the quivers are empty, further releases cease and the archers return to their sidearms after recovery. Restart restores the authored ammo.

The [mixed skirmish](http://localhost:5173/?mode=command&arena=ranged-skirmish) fields eight spear warriors and four bowmen on each side. Hill is commanded by the CPU and uses the same ammunition, switching, targeting, physical contact and command rules. Select Reed wall and Engage nearby, then select Reed reserve and Shoot visible targets. Incoming arrows can hit shields, bodies, allies and terrain. Displayed enemy weapon and aiming phases are visible information, while enemy ammunition counts remain private.

## Reproducible evidence

The [420-tick archery trace](benchmarks/m3-ranged-trace.json) records twelve releases, twelve shield interceptions and all four quivers exhausted. The stationary facing Hill shields protect the target line in this fixture. The [mixed battle trace](benchmarks/m3-ranged-skirmish-trace.json) resolves at tick 1528 (50.9 s) with Reed victory through Hill's total incapacity. Reed released 60 arrows and Hill released 38. The forces suffered 16 and 45 wounds respectively, including 12 and 28 arrow wounds. The retained event ring records friendly injury. Four Reed and twelve Hill warriors were incapacitated. One arrow remains airborne at resolution and its state remains frozen in the terminal trace. The CPU executed normal Shoot, Move, Rally, Hold and Engage submissions successfully.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --ranged > ranged-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --ranged-skirmish > mixed-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < ranged-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/rangedBenchmark.ts
```

The [volley and accuracy benchmark](benchmarks/m3-ranged-benchmark.json) measures two consecutive volleys with both sides shooting over 240 ticks. At the intended 100-versus-100 scale, 200 arrows were simultaneously active. There were 396 releases, 184 wounds and 14 incapacitations. Headless tick cost on the development container measured 5.07 ms at p95, 6.27 ms at p99 and 6.50 ms at maximum. This is a bounded unobstructed volley workload; complex terrain and renderer stress remain scheduled for later qualification.

| Distance | Condition | Body hits / 64 fixed seeds | Mean release tick including initial switch |
| --- | --- | --- | --- |
| 10 m | Fresh | 64 | 91 |
| 25 m | Fresh | 41 | 91 |
| 50 m | Fresh | 16 | 91 |
| 80 m | Fresh | 5 | 91 |
| 25 m | Fatigue and left-arm wound | 16 | 145 |

The accuracy stations use a stationary rear-facing target with an unprotected incoming direction. They measure the current authored angular spread, physical contact geometry and impaired handling. These are simulation calibration results, not historical hit-rate claims.

## Rules and verification

The [ranged design](../design/ranged.md) captures the historical evidence, provisional profile values, physical stowed-shield pose, switching rules, ballistic flight, friendly interference, shared damage phase and observation boundaries. Tests cover exact ammunition consumption, canceled draws, recovery, release while the shooter is later injured, initial overlap, moving friendly interception, shield and static hits, body/corpse contact, ground/boundary termination, group revisions, morale, hidden observations, equal-tick rate invariance and replay regeneration. The updated engine preserves the earlier build identities.

The containerized verification passed all quality gates and 299 headless tests across 35 files. The full browser suite passed all 21 cases and the two ranged browser cases passed again after the exhaustion fix. All fifteen recorded milestone traces replayed byte-for-byte, including both new ranged traces. An independent review identified that exhausted archers retained their bow indefinitely. The fix adds automatic sidearm switching gated by the final recovery deadline and regression coverage for continuing and interrupted Shoot orders. The existing Babylon bundle-size warning remains.

## Remaining work

Directional perception, varying terrain height, weather and fire extend the projectile system during the next M3 milestones. Aerodynamic drag, predictive leading, wider bow/arrow profiles, armor-specific penetration, more detailed held/stowed animations and broader tactical calibration remain on the roadmap. The present gravity-only low-arc model and timing coefficients are provisional.
