# L16 Volley Yard checkpoint

Open **Scenarios → Volley Yard** in the [command preview](/?mode=command&arena=volley-yard).
Select Reed's archers, issue **Shoot visible targets**, and start the clock. The archer list shows
their current focus while they draw or aim, and the battlefield renders the released arrows
through the ordinary Worker.

The `l16-archer-distribution-v1` ruleset preserves personal sight and range, target condition,
contact recency, and the known static and friendly-body lanes. A shooter first finds the best
viable shot in the existing recency and distance ranking. Among shots of the same recency within
12% of its range, capped at 4 m farther, the archer prefers the target with fewer friendly archers
already drawing or aiming at it. Ties use the original distance and target ID order. A same-tick
archer with one viable shot in the comparison band goes first. Other archers choose afterward,
with stable archer ID order within each pass. A target outside the comparison band can still be
selected when closer lanes are unavailable.

A commitment survives other archers' decisions and moving targets as long as it remains usable.
Losing personal sight ends that archer's commitment, even if a friendly observer still sees the
target. The ordinary release check still applies to newly obstructed lanes. After release,
projectiles follow their physical launch and collision paths. The focus list contains own
archers and currently visible enemy contact IDs. Hill's CPU uses the same authoritative Shoot
order, with an observation-only check for available lanes.

## Matched trials

Seed 160017, six archers, and otherwise matched exposed targets. The laterally shifted low
screens let observers see over cover while their nominal shot lanes still meet it.

| Trial | Opening commitment |
| --- | --- |
| Legacy acquisition | All six choose the center target |
| Comparable shots | Two per target. Draw tick 31, aim tick 76, six releases at tick 91 |
| One clear lane | Six on the center target while all three enemies remain visible |
| Split cover | Different lanes from the two ends of the line, with all selected nominal lanes clear |
| Asymmetric cover | The archer with one clear lane draws on center. The other archer uses the comparable left lane |
| One closer target | Six on the materially nearer center target |
| Personal target loss | Two draw commitments end at ticks 69 and 71. Four unaffected archers release at tick 91 |
| Hill CPU | Same two-per-target opening after an actual CPU Shoot order |

Replays cover separate friendly groups starting their draws at different ticks, target movement
that improves another shot, a friendly body in the lane, and a matched target displacement
after release. The released positions and velocities remain identical before either path can
hit the moving target. The existing ranged drill and the structures-v3 screened-fire trace
match the pre-change baseline byte for byte.

The population-cap trial uses 100 archers per side. Each side assigns its opening shots to 100
distinct opponents, at one shooter per target. The legacy and current versions each release 200
arrows and replay exactly. With constrained-lane admission and commitment filtering, one
container run measured p95 authority times of 7.0 ms for the legacy fixture and 9.0 ms for the
current fixture. These timings include the full battle tick and exclude observation
serialization and replay. They characterize this open-lane workload.

## Reproduction

```sh
docker compose run --build --rm -T tools pnpm test tests/simulation/archerDistribution.test.ts
docker compose run --build --rm -T browser pnpm test:browser tests/browser/volleyYard.spec.ts
docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --volley-yard equal
docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/archerDistribution.ts
```

Other headless layouts are `one-clear`, `split-cover`, `closer`, `loss` and `cpu`.
