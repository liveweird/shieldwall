# L20j Battlefield shadows

## Matched cover and visibility

The Chromium trial keeps the same 24 warriors, Timber Gate layout, seed and paused opening tick. It runs in daylight, heavy rain and moonlight. At both Overlook and Close inspection the ground received shadows and the sampled Reed warrior stood exactly on the heightfield. All three conditions registered eight visible gate boards and the scrub cluster as directional shadow casters. Each paused sample rendered at least three new frames without rebuilding the shadow map.

| Condition | Visible Hill warriors | Enabled shadow casters | Registered shadow-list meshes |
| --- | ---: | ---: | ---: |
| Daylight | 12 | 102 | 126 |
| Heavy rain | 12 | 102 | 126 |
| Moonlight | 0 | 58 | 70 |

Daylight and rain have 12 fitted body casters per faction. Moonlight has the same 12 Reed bodies and no Hill body caster, figure or enemy mesh. Moving into Close inspection changed the selected Reed models from formation to inspection detail while retaining the same enabled caster counts. All three Chromium cases passed. Logs and captures are in `test-results/overnight-2027-01-01/shadow-conditions-browser/`.

## Native 200-warrior workload

Native Chrome on the Apple M5 Max ran the same frozen fitted-roster build at each condition. The recorded browser canvas was 1,446 × 958. Each row has two complete battles and three additional restarts. Two runs in each fixture had the same terminal observation. The rows use separate test sessions on the same host, which was also running qualification work.

| Arena and setting | Graphics | 1× Overlook p95 | 1× Close p95 | 4× Overlook p95 | Achieved at 4× |
| --- | --- | ---: | ---: | ---: | ---: |
| Timber Gate, daylight, full | WebGL 2 | 17.2 ms | 16.1 ms | 26.6 ms | 3.99× |
| Timber Gate, heavy rain, full | WebGL 2 | 17.4 ms | 17.1 ms | 33.3 ms | 4.01× |
| Timber Gate, heavy rain, simpler | WebGL 2 | 17.4 ms | 17.1 ms | 25.5 ms | 4.00× |
| Timber Gate, heavy rain, full | WebGPU | 25.1 ms | 25.0 ms | 33.7 ms | 4.00× |
| Reedwater Ford, moonlight, full | WebGL 2 | 9.7 ms | 9.9 ms | 9.5 ms | 4.01× |
| Meadow, fog, full | WebGL 2 | 9.5 ms | 9.9 ms | 18.0 ms | 3.99× |

The full rainy Gate registered 914 shadow casters at 1× Overlook. Simpler distant shadows registered 213 in the same fixture. The four views under different light and weather have different visible populations, so the timings characterize each case. The WebGPU 4× window was above the provisional 33.3 ms frame target. Reports are in `test-results/overnight-2027-01-01/native-shadows-*/`.

A separate 30-battle wet Gate run on the earlier fitted-roster preview matched the final tick of 3,600 and the same terminal observation in every battle. All 33 monitored Workers retired. Across the 29 uninterrupted 4× repeats, median frame p95 was 26.4 ms and the range was 25.8–33.1 ms. The run logged no browser errors. See `test-results/overnight-2027-01-01/native-gate-soak-30/report.json`.

## Wet Gate WebGPU follow-up

Native Chrome ran the published World and Combat Playtest with a 1,446 × 958 tactical canvas. The four sessions used full, simpler, simpler and full distant shadows in that order. Each setting finished eight 200-warrior battles at tick 3,600. Every battle produced the same terminal observation hash. All 28 tracked Workers retired without reported errors.

| Distant shadows | Complete 4× recordings | Frame p95 minimum / median / maximum | Recordings over 33.3 ms |
| --- | ---: | --- | ---: |
| Full | 6 | 25.70 / 33.30 / 33.40 ms | 2 |
| Simpler | 6 | 25.10 / 25.80 / 33.30 ms | 0 |

The recordings exclude the first mixed-rate battle in each session. These timings characterize this Mac and fixture while other work was running on the host. **Display & sound → Simpler distant shadows** is the qualified option for this workload. The raw trials and calculation are in `test-results/l20j-webgpu-shadow-followup/`.
