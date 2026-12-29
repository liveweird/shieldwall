# L08 Natural Gate Qualification

Run `pnpm exec tsx scripts/qualification/shiftingNaturalTraffic.ts double v5`, `double v6`, or `dense v6` in the repository tools container. These workloads use terrain heightfields to define the necks. The double workload has two shifting necks joined by a broader chamber. Its through groups travel both necks, and a center group approaches the south neck from the chamber. The dense workload combines a shifting ford exchange with seventeen independent wing marches on both banks.

| Workload | Actors | Groups arrived | Last arrival | Peak groups per gate | Minimum spacing | Tick p95 |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| Double, V5 | 9 | 4 | 2629 | 2 and 2 | 0.641 m | 0.78 ms |
| Double, V6 | 9 | 4 | 2431 | 1 and 1 | 0.710 m | 0.62 ms |
| Dense, V6 | 200 | 20 | 916 | 2 | 0.725 m | 3.96 ms |

V5 staged the yielding formation at the selected later gate, which let it enter its earlier neck during staging. Its handoff checked the selected gate's exit while both gates were claimed. V6 uses the yielding formation's own entry gate, tracks occupancy across all claimed gates, and checks the ordered passage exits before handing off. This removed repeated routing around the staged formations and finished the double workload 198 ticks sooner.

Eighteen groups moved concurrently during the dense workload. All twenty ordered groups arrived. The terrain geometry check swept each moving infantry actor on every tick and rejected jumps over 0.2 m. The double workload sampled body separation every tick and the dense workload sampled it every ten ticks. The table reports one local container run and includes simulation tick time only. All three workloads replayed exactly. A focused regression checks that the leading group enters the far neck before the yielding group under V6. Ten archived V1–V5 traces also replayed byte-for-byte. See `test-results/l08-v6-natural-qualification.log`, `test-results/l08-v6-preserved-replays.log`, and `test-results/l08-v6-checkpoint.log`.

V6's interacting reservations are qualified for infantry and static terrain. The population-cap run stresses concurrent wing motion around the gate while six warriors use the neck. The passage exit has open landing space. Experiments with parked formations obstructing that landing exposed post-passage reshuffling delays. Changing hazards, mounted traffic, and dense reshuffling on occupied landings remain separate experiments.

The interacting reservation is qualified for a serial corridor whose traversals progress along the same axis. Gate direction still uses the order's longitudinal endpoints, and route gate ordering uses the broad gate geometry. A route that crosses parallel necks in opposite directions and returns to its starting bank therefore needs per-segment direction and exact slice entry ordering before this policy can cover it.
