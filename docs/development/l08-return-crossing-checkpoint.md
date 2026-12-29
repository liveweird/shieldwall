# L08 Return Crossing

Open **Scenarios → Return Crossing** in the [command preview](/?mode=command&arena=return-crossing).
Preview the prepared orders to see each line cross a shallow neck, cross the north bank, and
return through the other neck. Issue either line's move, advance briefly, pause, and issue the
other move to give the orders different ages.

The two natural necks are parallel, with separate mouths and exact terrain slice geometry. The
south landings are separated by an impassable channel, while the north landings join on broad
ground. Both orders end on the same longitudinal bank where they started. The previous V7 rule
sees no transit from those endpoints. In the matched control, both lines enter different necks,
meet on the northern connector, and remain blocked through tick 3600.

The opt-in `l08-terrain-gates-v8` ruleset reads per-neck direction and first entry from checked
member routes through actual slices. It stages the yielding line at its own entry. The first
reservation covers both necks atomically. The handoff waits until the first line's bodies clear
the claimed terrain and no remaining planned footprint enters either neck. This allows a line
to return behind the first neck's longitudinal exit plane after crossing the second neck.

| Priority | First entry order | Handoff tick | Last arrival | Minimum separation |
| --- | --- | ---: | ---: | ---: |
| Older west line | West northbound, east southbound | 1088 | 2638 | 0.64048 m |
| Older east line | East northbound, west southbound | 1169 | 2400 | 0.85000 m |

Each neck holds at most one group at a time in both orders. The west-first trial uses occupied
landing recovery after the handoff. The simulation regression checks every accepted terrain sweep,
bounds movement and body separation, and replays both command-age orders and the blocked V7
control exactly. Seven V1–V7 traces also match their outputs from the published baseline
byte for byte. A third group ordered to stop inside the claimed neck waits until the
returning lines release it. Pairing uses each gate's first remaining complete transit. Repeated
complete reversals through the same gate are outside this fixture. A claim considers every
remaining footprint contact, including partial entries and returns through the same mouth.

```sh
docker compose run --build --rm -T tools pnpm test tests/simulation/returnCrossing.test.ts
docker compose run --build --rm -T browser pnpm test:browser tests/browser/returnCrossing.spec.ts
docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --return-crossing west-first
```

The headless runner also accepts `east-first` and `v7`.
