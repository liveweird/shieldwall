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

The browser compares each flame alone and both flames together against zero point-light intensity at the same paused view. All three views show warm changes on nearby terrain and the fitted rank. Fewer than one percent of projected probes beyond both ranges changed by the defined warm-pixel threshold. A probe near a solid edge can sample a foreground surface. The first trial used the directional light as its single shadow caster. Its clear-wall comparison is the baseline for the local shadow pilot below.

Native WebGL 2 on the M5 Max held each of the six preset and camera combinations at tick zero. Every matched 90-frame sample kept the same directional caster count and recorded zero shadow-map rebuilds with firelight enabled and reduced effects. At 1,446 × 958, frame p95 ranged from 8.5 to 9.8 ms with firelight and from 8.9 to 9.5 ms with reduced effects. These are short paused samples. The native report is in `test-results/overnight-2027-01-01/fire-lighting/native-matched-settled/report.json`.

Local logs, captures and exact traces are in `test-results/overnight-2027-01-01/fire-lighting/`. The scoped renderer tests also cover three overlapping sources, source reordering, extinction and low device light limits.

## Light source handoffs

The renderer keeps a point light attached when its source stays selected. When another observed flame takes a slot, it can reuse the departing source's light and update its position, range, and intensity in the same frame. A light is disposed when the selected set shrinks.

In 128 alternating handoffs, Babylon NullEngine went from 130 light additions and 128 removals to two additions and zero removals before cleanup. Both runs peaked at two active lights. The focused tests check mesh bindings, source properties, and cleanup. The day, dusk and moonlight browser checks passed with the revised renderer. The measurements count light registrations. Local logs are in `test-results/firelight-source-swaps/`.

The native render benchmark holds the Timber Gate camera and battle tick fixed and alternates the same two light slots between two rankings on every frame. It pairs stable and alternating rankings with local shadows on and off, in both run orders on WebGL 2 and WebGPU. Each of the 16 windows samples 128 settled frames. The benchmark includes software checks for a stalled render loop and for context loss.

Both light slots and their shadow maps kept the same identities until cleanup. Every window recorded zero redraws on the directional map and fixed local map. Only shadowed alternating rankings redrew the reassigned map, with exactly 768 cube faces per window. Overall frame p95 ranged from 9.1 to 10.4 ms on the M5 Max. With shadows enabled, the median frame p95 moved from 9.70 to 9.95 ms on WebGL 2 and from 9.85 to 9.55 ms on WebGPU. These are short matched measurements of one paused scene. WebGPU timestamps were unavailable. See the [native report](https://github.com/liveweird/shieldwall/releases/tag/firelight-handoff-qualification) in the prerelease evidence archive.

To repeat the capture, start a containerized Vite server and build the browser driver image. Then run the native Chrome qualifier from the repository root with the development server URL. Use a new output directory.

```sh
docker compose up --build -d dev
docker build --target browser -t shieldwall-firelight-handoffs:browser .
SHIELDWALL_QUALIFICATION_CASE=firelight-handoffs \
  SHIELDWALL_QUALIFICATION_BROWSER_IMAGE=shieldwall-firelight-handoffs:browser \
  bash scripts/qualification/qualify-native-chrome.sh http://127.0.0.1:5173 test-results/firelight-handoffs
```

## Walls and the burning gate

The three Firelight presets cast local shadows from the visible standing gate boards and observed stone walls. Each of the two allowed fire lights can own a 128 × 128 cube map. A source change or a change to the caster meshes refreshes the map. The gate boards leave the caster list when the structure collapses. Reduced effects and loss of a visible source release its map.

The browser compares the same warm light with the gate boards removed from and restored to its caster list. On native WebGL 2 and WebGPU, the solid boards suppressed all 38 warmed ground probes behind the gate. The settled paused views rendered zero additional cube faces. The four software browser cases also confirm light on near-side terrain and fitted warriors, and the surviving flame’s stone casters after collapse.

On the M5 Max, two live comparisons per renderer covered ticks 12 through 64. Median scene-render CPU time grew from 1.08 to 1.47 ms on WebGL 2 and from 1.35 to 1.90 ms on WebGPU. Overall frame intervals were variable in both the paired control and pilot runs. The comparison qualifies visible occlusion and local render cost on this fixture. Local reports are in `test-results/l20k-firelight-wall-shadows/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --fire-lighting night < /dev/null > timber-gate-lighting.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < timber-gate-lighting.json > timber-gate-lighting-replayed.json
cmp timber-gate-lighting.json timber-gate-lighting-replayed.json
```
