# Hamlet Yard and arrow effectiveness

## Hamlet Yard

Open Hamlet Yard from the scenario menu and select **Reed wall**. Enter X −5, Z −12.5 for the open approach or X 5.5, Z −12.5 for the fenced yard. Choose **Issue move** while paused, then start the clock. Restart the scenario to compare the other approach at the same seed. The two openings are also available as [headless runs](#reproduce-the-checks).

The new layout uses the original Cliff Hamlet terrain and 12v12 roster. The lower yard borrows the central opening and square well from the [hamlet study](../design/reference/environment/layouts/hamlet-fieldstone-24x20m-plan.png) and fits them to the valley. The timber sides are solid at the same height as their cover geometry. Two posts leave a 2.8 m opening. The well uses a flush plank cover so the visible top agrees with the volume that stops a descending arrow.

The full Reed rank arrived via open ground at tick 171 and through the yard at tick 435. The yard route compressed at the gate and reformed inside. All six crossed through the opening, and no warrior entered the footprint of a solid prop. The fixed sight and projectile probes passed through the gap and stopped at solid panels. Both approach traces replayed byte for byte. The original Cliff Hamlet ascent trace also matched the baseline byte for byte.

Three focused browser checks passed across the candidate run and an isolated retry. The combined run passed the yard route and original Cliff Hamlet. The open approach passed on its own after the first run timed out during browser context setup. Both Hamlet Yard camera views are saved under `test-results/overnight-2027-01-01/qualification/`.

The isolated production candidate passed `pnpm verify`, including 1,395 tests across 216 files and the web build. The candidate uses the relevant existing environment art from the start of the session. The [local production preview](http://127.0.0.1:4181/?mode=command&arena=hamlet-yard&renderer=webgl) rendered the yard and accepted the gate order. Its source and static output are stored with the overnight evidence.

## Arrow effectiveness

The qualification samples both factions' observations every tick and reconciles each faction's releases with ammunition spent. It joins releases and outcomes by projectile ID within each faction's view. Draw counts begin when an archer enters draw. The report also identifies draws or aims still active at the cutoff.

| Combined Skirmish seed | Draw starts | Active draw or aim at end | Releases | Shield blocks | Body hits | Misses |
| ---------------------: | ----------: | ------------------------: | -------: | ------------: | --------: | -----: |
|                  13116 |         106 |                         0 |       32 |            19 |         8 |      5 |
|                  13117 |          16 |                         0 |        8 |             3 |         2 |      3 |
|                  13118 |          16 |                         2 |       10 |             3 |         3 |      4 |
|                  13119 |          28 |                         0 |       22 |            11 |         6 |      5 |
|                  Total |         166 |                         2 |       72 |            36 |        19 |     17 |

The four mixed battles accounted for every released arrow. Releases ranged from 30% to 79% of draw starts. Shields stopped half the releases across all seeds, with individual seeds ranging from 30% to 59%. All 19 body hits produced recorded arrow wounds. One warrior with arrow wounds and no other recorded wounds became incapacitated 200 ticks after the first arrow wound in seed `13116`. That interval measures the observed sequence of events.

An opt-in diagnostic accounted for all 92 cancellations. Each cancelling archer lost Shoot intent on the same tick that an order for their group executed. Rally accounted for 68, Move for 14, and Hold for 10. All 68 Rally interruptions occurred in seed `13116`. The original 21 traces remained byte-identical with diagnostics enabled and disabled. This identifies a CPU order timing issue in the measured runs. Routine recovery is the first behavior to compare, with the urgent movement and morale decisions retained.

Eight matched single-shot pairs at 24 m used the same target equipment and release tick. Turning the target to face the archer changed body hits from five to two and shield blocks from zero to five. Three shots intercepted at the front hit the body in their rear-facing pair. The other two missed in their rear-facing pair. The measured coverage and wound cases give L19 a starting point.

The original mixed Skirmish control released 98 arrows. It recorded 43 shield blocks, 40 body hits, 14 misses and one arrow in flight at the cutoff. Use these counts as a measurement control. Combined Skirmish uses a different roster, rules and orders. All 21 traces replayed exactly.

### Finish viable draws

Combined Skirmish offers **Finish viable draws** under **CPU archer orders**. This opt-in ruleset keeps an existing Shoot order when the CPU would otherwise issue a routine Rally and every current draw still has an observed clear lane. The original cohort has at most 80 ticks to finish. Urgent safety orders, loss of a visible target, a newly blocked lane and interruption can close the window. Standard orders use the original ruleset.

| Seed `13116`, 24 warriors | Standard orders | Finish viable draws |
| ------------------------- | --------------: | ------------------: |
| Releases                  |              32 |                  72 |
| Shield blocks             |              19 |                  51 |
| Body hits and wounds      |               8 |                  16 |
| Misses                    |               5 |                   5 |
| Rally cancellations       |              68 |                   0 |
| Move and Hold cancellations |             6 |                   6 |

Both runs reached the same tick-3600 time-limit draw. Both archer groups spent all 36 arrows in the opt-in run. No arrow hit a friendly body or terrain in either run. Three of the observed warriors with only arrow wounds became incapacitated in the opt-in run, 200, 240 and 315 ticks after their first arrow wound. The corresponding standard run recorded one, at 200 ticks. Both variants use the same release, flight and wound calculations.

The other three seeds, `13117` through `13119`, produced the same orders, battle states and outcomes after normalizing the ruleset identifier, build label and per-archer focus added for this trial. All 25 trial and comparison traces replayed exactly. The 21 previous traces also matched byte for byte. Seventeen focused CPU cases passed, including the 24-, 80- and 200-warrior scenario contracts, interrupting threats, blocked lanes and replay. The browser test changed the selector and verified that the seed and choice survived restart. Evidence is under `test-results/overnight-2027-01-01/bow-commitment-reviewed/` and `combat-candidate-checks/browser.log`.

Use the same seed in spectator mode to compare. [Standard orders](http://127.0.0.1:4183/?mode=command&arena=combined-skirmish&size=24&spectate=1&seed=13116&renderer=webgl) · [Finish viable draws](http://127.0.0.1:4183/?mode=command&arena=combined-skirmish&size=24&spectate=1&seed=13116&bow-commitment=1&renderer=webgl).

## Reproduce the checks

```bash
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --hamlet-yard open
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --hamlet-yard yard
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/arrowEffectiveness.ts
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/arrowEffectiveness.ts --bow-commitment --ranged-diagnostics
```

The overnight runs saved local traces, results and logs under `test-results/overnight-2027-01-01/hamlet-sim/`, `test-results/overnight-2027-01-01/l18/replicates/` and `test-results/overnight-2027-01-01/qualification/`.

## Wider Bow Commitment qualification

Sixteen matched 24-warrior matches covered seeds `13116` through `13131`. Both CPUs used the same fixture in each pair. The trial only changes how the CPU handles routine Rally during viable bow draws. The original four pairs matched the earlier trace files. Every one of the 44 traces in the 24- and 80-warrior samples replayed exactly.

| 24-warrior sample | Standard orders | Finish viable draws |
| --- | ---: | ---: |
| Releases | 399 | 565 |
| Body hits | 104 | 155 |
| Shield blocks | 226 | 324 |
| Misses | 69 | 86 |
| Recorded arrow wounds | 104 | 153 |
| Executed-order draw cancellations | 434 | 99 |
| Rally cancellations | 348 | 14 |
| Move cancellations | 54 | 53 |
| Hold cancellations | 32 | 32 |

Eight pairs had equal battle traces after accounting for build metadata and the trial's archer state. Seven changed the battle state but kept the outcome. Seed `13126` changed from a draw at tick 3,600 to a Hill victory at tick 2,244. The trial remains opt-in.

All six 80-warrior pairs reached the same results and released zero arrows. In the `13120` probe, friendly infantry blocked a preferred lane in 152 of 180 bow-group evaluations from tick 1 to 900. Reed found eight clear lanes at tick 711. All eight archers started drawing at tick 742. At tick 771, one preferred lane became blocked by two friendly warriors. The CPU replaced Shoot with Move on the next tick and all eight archers cancelled. In the 24-warrior `13116` probe, both Reed archers had clear lanes at the start. Four archers across the two factions released at tick 92. The paired probes used different seeds. They establish the recorded opening events without isolating the effect of population, and only one 80-warrior opening had lane instrumentation in that comparison.

The 80-warrior sample establishes replay and outcome continuity for these seeds. Its unused firing opportunities and any effect of the trial at that size remain unmeasured. Per-seed and lane-probe evidence is in `test-results/overnight-2027-01-01/arrow-matrix/`.

The qualifier accepts repeated `--combined-seed` arguments and can skip the unrelated stations with `--combined-only`:

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/arrowEffectiveness.ts \
  --combined-only --combined-size 80 --combined-seed 13120 --bow-commitment --ranged-diagnostics
```

## Six matched 80-warrior openings

Both CPUs used the default Combined Skirmish ruleset for seeds 13116–13121 through tick 900. Each instrumented run matched the trace and ranged log of its untouched control byte for byte. All 16 archers had friendly blockers on their nearest nominal lanes at tick one in every seed.

Of 1,080 bow-group evaluations, 968 were vetoed by a friendly in an eligible archer's nearest nominal lane, 105 had a threat within 4 m, and seven found a group shot. In 314 of the friendly vetoes another eligible archer in the group had a clear nearest nominal lane. Only Reed in seed 13120 issued Shoot. Its eight draws began at tick 742 and were cancelled at 772 after the Shoot order ended. The sampled openings released zero arrows.

The probe checked the nearest personally visible target for each eligible archer and recorded whether the nominal lane was clear. It did not measure alternate targets, launch dispersion, moving interception or actual hits. Repeated checks can include the same position. The per-seed table, controls, instrumented traces and probe source are in `test-results/l18-opening-followup/`.

## Strict-majority bow commitment

The isolated candidate delayed ordinary Advance only while a strict majority of eligible archers had clear preferred lanes and each archer in the original draw group kept a personally visible focus. The candidate kept the stock 4 m near-threat floor and added a conservative friendly-clearance check before a retained draw could release.

In the 80-warrior opening at seed `13120`, all eight Reed archers started drawing at tick 742. **Finish viable draws** cancelled them at 772. The candidate retained their draws as clear lanes fell from seven at 771 to six at 781 and five at 791. At tick 801, four lanes remained clear and four were blocked by allies. Advance executed at 802 and cancelled all eight draws. The threat stayed more than 6 m away throughout those decisions. Neither run fired an arrow, so this opening never reached the candidate's release check.

The 24-warrior control at seed `13116` matched the paired control through all 900 ticks aside from the ruleset identifier, with 16 releases, one enemy body hit, 11 shield contacts and zero friendly body hits in each run. All four traces replayed exactly and 50 targeted tests passed. The experiment remains isolated because the target opening recovered zero shots. Logs and diagnostics are in `test-results/l18-safe-bow-commitment/`.

## Wide archer deployment

The optional 80-actor deployment starts the Reed bow rank farther east under Standard orders. Each of six previously silent CPU openings fired eight arrows from the new deployment. The same seeds and the default seed produced no friendly arrow contacts before battle end. [Wide Archer Deployment checkpoint](l18-wide-archer-deployment-checkpoint.md).
