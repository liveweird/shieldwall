# L14 Wooded Gorge checkpoint

Open **Scenarios → Wooded Gorge** in the command preview, or open
[`/?mode=command&arena=wooded-gorge&renderer=webgl`](/?mode=command&arena=wooded-gorge&renderer=webgl).
Reed has six spearmen and two bowmen against sixteen Hill warriors commanded by the CPU.
**Prepare floor defense** and **Prepare ridge defense** set the spearmen's destination. Use the
ordinary route preview and Move order, then start the battle clock. The floor keeps the line below
the neighboring banks and forces a file through the bends. The east ridge is longer and lets the
six files march abreast in view of the opposite ridge slope.

The (52 × 56) heightfield is dry. Steep stone faces are visible from the overlook and constrain
sweeps and sight. The trunks are fourteen separate solid obstacles. The projected obstacle
bounds match the rendered trunks. The crown and foliage art are non-colliding. Woodland cells
obscure sight whether or not a trunk is present. The crest obstructs a low line across the ridge
and admits an elevated view from the crest itself. Physical banks and trunks can intercept arrows,
while optical woodland alone permits flight. The player and Hill CPU use their normal filtered
observations and existing movement rules.

## Matched approach trial

Seed 140017, the same six spearmen, the same start, the same terrain and two stationary sentries.
The table reports actual arrival and displacement, alongside the public route preview's terrain
cost. Exposure counts Reed wall members Hill saw at least once.

| Approach | Route | Preview cost | Mean warrior distance | Arrival tick | Highest foot elevation | Wall members exposed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Floor | Single file, reforms to six files | 37.31 m | 32.59 m | 975 | 0.20 m | 0 |
| Ridge | Six files | 56.39 m | 43.17 m | 1132 | 7.25 m | 6 |

Qualification checks legal movement sweeps, body separation and exact replay. The defense uses
the same physical layout with the full Hill CPU and Reed command sequence. Reed reaches the floor
at tick 1015. Hill issues 31 CPU commands and the observed fight contains ten arrow releases. The
defense holds to a time-limit draw at tick 3600. Moving the concealed Reed wall 1 m yields identical
Hill observations, decisions and command histories over the first 30 ticks. The dense trial adds
twenty-four eight-warrior wing groups to the matched floor exercise. All 25 Reed groups arrive
by tick 975, with all 25 moving concurrently at peak. The fixture checks 21,835 movement sweeps
and a minimum body-center separation of 0.750 m. Authoritative tick p95 was 42.1 ms in the
container, excluding the qualification harness and replay.
Overhangs and cave approaches remain a separate L14a arena trial.

## Reproduction

```sh
docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/woodedGorge.ts
docker compose run --build --rm -T tools pnpm test tests/simulation/woodedGorgeGeometry.test.ts
docker compose run --build --rm -T browser pnpm test:browser tests/browser/woodedGorge.spec.ts
docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --wooded-gorge defense
```

The headless runner also accepts `--wooded-gorge floor` and `--wooded-gorge ridge`. Supply a
numeric seed after the exercise to repeat it with a different seed. The browser test captures
the overlook and close camera on the actual Worker-backed map and checks camera changes preserve
the paused battle state.
