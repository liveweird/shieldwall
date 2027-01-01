# L20k Firelight at Timber Gate

Open `/?mode=command&arena=fire-lighting&light=night`. Use **Ambient light** to compare daylight, dusk and moonlight with the same gate, combatants and two fires. Use **Close inspection** on the Reed crossing rank to see the light on the fitted figures. The **Reduced effects** button in **Display & sound** leaves the observed flames and smoke visible and switches off their point lights.

## Matched battle conditions

The trial uses the existing destructible Timber Gate rules. The two fuels ignite on tick zero. One is linked to the gate and the other is a small stubble patch. The three presets change only ambient illuminance, to 24,000, 2 and 0.015 lux. Reed initially observes both flames and both smoke effects. The Hill sentry initially observes smoke at the gate without a flame. The two light ranges overlap across the Reed crossing rank.

| Tick | Observed event |
| ---: | --- |
| 0 | Both flames and their plumes are visible to Reed. |
| 71 | The stubble flame expires. Its smoke remains. |
| 118 | The stubble smoke clears. |
| 139 | The gate collapses. The burning fuel beside it remains visible. |

Every event occurs at the same tick in all three presets. All three CLI traces replay byte for byte. The original dry and wet Timber Gate and dry, rainy and moonlit Ember Meadow runs match their pre-trial traces.

## Local lighting

The renderer ranks visible flames by strength, radius, height and stable observation ID. It uses at most two point lights, with fewer on devices that need to reserve capacity for the sky and directional light. The other observed flames and plumes still render. The light originates 0.6 flame heights above the observed base. Its finite range in metres is the flame radius plus 5.2 times the observed strength. Both the StandardMaterial terrain and the fitted PBR figures use that range. The same observation and battle tick reproduce the same light state. Extinction, observation loss, and reduced effects remove the corresponding lights.

The browser compares each flame alone and both flames together against zero point-light intensity at the same paused view. All three views show warm changes on nearby terrain and the fitted rank. Fewer than one percent of projected probes beyond both ranges changed by the defined warm-pixel threshold. A probe near a solid edge can sample a foreground surface. The shared directional light is the only shadow caster among the lights. The point lights can reach through a solid wall in the renderer. Authoritative fire visibility retains its own occlusion rules.

Native WebGL 2 on the M5 Max held each of the six preset and camera combinations at tick zero. Every matched 90-frame sample kept the same directional caster count and recorded zero shadow-map rebuilds with firelight enabled and reduced effects. At 1,446 × 958, frame p95 ranged from 8.5 to 9.8 ms with firelight and from 8.9 to 9.5 ms with reduced effects. These are short paused samples. The native report is in `test-results/overnight-2027-01-01/fire-lighting/native-matched-settled/report.json`.

Local logs, captures and exact traces are in `test-results/overnight-2027-01-01/fire-lighting/`. The scoped renderer tests also cover three overlapping sources, source reordering, extinction and low device light limits.

## Light source handoffs

The renderer keeps a point light attached when its source stays selected. When another observed flame takes a slot, it can reuse the departing source's light and update its position, range, and intensity in the same frame. A light is disposed when the selected set shrinks.

In 128 alternating handoffs, Babylon NullEngine went from 130 light additions and 128 removals to two additions and zero removals before cleanup. Both runs peaked at two active lights. The focused tests check mesh bindings, source properties, and cleanup. The day, dusk and moonlight browser checks passed with the revised renderer. The measurements count light registrations. Rendered frame timing under frequent handoffs and wall occlusion remain open. Local logs are in `test-results/firelight-source-swaps/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --fire-lighting night < /dev/null > timber-gate-lighting.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < timber-gate-lighting.json > timber-gate-lighting-replayed.json
cmp timber-gate-lighting.json timber-gate-lighting-replayed.json
```
