# M3 — Battlefield milestone

The battlefield milestone combines physical arrows, directional sight, consequential terrain, weather and night, fire and destructible cover. All playtests run the same fixed-tick engine as the headless recordings.

| Skirmish | Recorded result and checks |
| --- | --- |
| [Open mixed battle](benchmarks/m3-ranged-skirmish-trace.json) | Reed wins through Hill's total incapacity at tick 1528. Both factions use finite quivers and ordinary combat orders. The trace retains friendly injury, and the [archery drill](benchmarks/m3-ranged-trace.json) records twelve shaft interceptions by a facing shieldwall. |
| [Weather ford](benchmarks/m3-weather-ford-trace.json) | Hill breaks Reed at tick 1708. The same match exercises route planning around deeper water, changing sight and wet footing, and ordinary CPU decisions through the weather front. |
| [Dry Ember Meadow](benchmarks/m3-fire-trace.json) | Reed breaks Hill at tick 683. Heat causes persistent burns, warriors route away, and the Hill commander orders withdrawals from observed fire. The [wet](benchmarks/m3-fire-wet-trace.json) and [night](benchmarks/m3-fire-night-trace.json) comparisons verify suppressed ignition and limited contact respectively. |
| [Timber Gate](benchmarks/m3-structures-trace.json) | A collapse clears the dry gate while [rain](benchmarks/m3-structures-wet-trace.json) preserves the matched obstacle. Both CPU matches run to the time limit. Swept-movement tests verify passage and four-group recovery after widening. |

The [perception checkpoint](m3-perception-checkpoint.md) covers faction-local contacts, shadows, picking and projectiles. The [terrain checkpoint](m3-terrain-checkpoint.md) records wading and real line-of-sight occlusion. The [weather](m3-weather-checkpoint.md), [fire](m3-fire-checkpoint.md) and [Timber Gate](m3-structures-checkpoint.md) checkpoints cover the matched environmental variants. Deterministic runs use the same commands and seeds at equal ticks, including active pause and 1×, 2× and 4× speed.

Full-population workloads cover terrain traffic, wet marches, arrow volleys and rebuilding the world during a collapse. Some clear-weather volleys exceed the provisional 10 ms p95 target. Sustained fast-forward, the rendered 200-warrior workload and physical Mac and Windows browser qualification remain in S23.

The container quality gate passed 421 headless tests and all 27 recordings re-exported exactly. The full browser sweep passed 32 cases. The final visible-collision correction was independently re-reviewed and passed both dedicated Timber Gate cases again.
