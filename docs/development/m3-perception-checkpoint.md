# M3 — directional perception checkpoint

Date 2026-12-24. S17 introduces `m3-perception-v1` with individual eye-height sight, a faction visibility union and persistent last-seen intelligence.

## Playtest

Open the [sight drill](http://localhost:5173/?mode=command&arena=perception). Reed's four archers initially have no visible enemies. The tall central screen blocks their sight while the low flanking wall can be seen over. Move Reed archers to X 13, Z 6, form four files facing 180°, and resume. Sighted Hill figures appear, their gear and shadows render, and the contact list records their positions and ticks. Form facing 0° to turn away. The previously seen warriors disappear and their dated last-seen rings remain in place. The overview, close inspection and free camera rotation remain available while paused. Form toward Hill again to reacquire the line and shoot.

The [fog skirmish](http://localhost:5173/?mode=command&arena=perception-skirmish) fields the mixed 12v12 bow and infantry scenario around tall and low cover. Hill's AI begins with its own limited observation and scouts using the ordinary movement command. Sighted opponents can be approached, engaged or targeted by archers with their own sightline. Last-seen intelligence supports reconnaissance movement.

## Replay evidence

The [900-tick sight drill trace](benchmarks/m3-perception-trace.json) records movement around the screen, a facing change, shooting, a hold and a second facing change. Eight of Reed's twelve arrows were spent. The terminal observation retains six last-seen enemy records at tick 760, while the simulation reaches tick 900. Hill remained able to observe all four Reed archers. Two Hill wounds were sustained.

The [mixed skirmish trace](benchmarks/m3-perception-skirmish-trace.json) uses the seeded CPU with the same line-of-sight policy. Hill broke Reed at tick 2013 (67.1 s), while eight Reed and one Hill warriors were incapacitated. The final observations retain different remembered enemy subsets and timestamps for each faction. Ten of Hill's ordinary movement and Shoot orders and two Engage orders were executed, plus a Hold order. Reed released six arrows in this scripted approach. The open-sight CPU regression independently exercises actual Hill releases under personal sight.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --perception > sight-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --perception-skirmish > fog-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < sight-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/perceptionBenchmark.ts
```

## Scale

The [perception benchmark](benchmarks/m3-perception-benchmark.json) exercises two opposing archer populations for 240 ticks with no AI, both in the open and among twenty cover obstacles. It records an isolated sight-frame and faction-memory workload, the complete authoritative tick and one faction observation with JSON serialization.

| Warriors | Obstacles | Peak observed arrows | Full tick p95 | Full tick p99 |
| --- | --- | --- | --- | --- |
| 24 | 0 | 24 | 1.99 ms | 3.70 ms |
| 80 | 20 | 80 | 5.33 ms | 8.10 ms |
| 200 | 0 | 200 | 7.67 ms | 12.62 ms |
| 200 | 20 | 200 | 7.25 ms | 22.29 ms |

The first implementation repeatedly cloned complete personal contact arrays while archers were tracking committed targets. Its 200-warrior workload took roughly 47–48 ms at p95. Shared immutable contact snapshots, a faction-union cache, direct single-target checks and checking local threat distance before sight reduced the open and covered volleys to the measured values above. One isolated frame and memory capture at 200 warriors measured 1.56 ms p95 without cover and 2.10 ms with cover. Complex pathfinding, dynamic terrain and maximum rendering load remain separate qualification workloads.

## Verification

The [perception design](../design/perception.md) specifies the provisional eye height, view cone, sight limit and phase order. Automated tests cover geometry, conscious and fallen participants, immutable snapshots, visible→last-seen→visible transitions, personal archer and melee eligibility, local morale, hidden-world equivalence for AI and faction state, release cancellation, event redaction and bounded faction identifiers. Equal tick Worker tests exercise pause and 1×/2×/4× scheduling. The browser test sweeps around the tall screen between overview and near ground while paused and verifies the actual live enemy mesh, shadow and pickable contact counts, as well as remembered contacts and reacquisition.

Independent review prompted validation of paired projectile observation timestamps and a same-tick terminal casualty regression. Shared damage already sets the incapacitated melee state before publication, and the new test verifies that the observed fallen state and sighting tick freeze at resolution. Additional tests confirm that local ally casualty and panic shocks require personal sight. The earlier S16 hosted formation test reported a React nested update warning. Battlefield projection telemetry now publishes after rendering, and the targeted six browser cases passed twice without that warning.

The final container quality gate passed 324 headless tests across 38 files, including schema generation, lint, asset validation, strict type checking and the production build. All 22 browser cases passed, including formation. All seventeen historical and current traces reproduced byte-for-byte. The existing Babylon bundle-size warning remains.

S18 supplies actual elevation and vegetation for the literal ridge/forest follow-up to the current tall/low solid-cover test. Tactical audio and minimap layers remain scheduled later. Their future inputs are the faction observation and event-time information, with a separate uncertain acoustic contact type when hearing is implemented.
