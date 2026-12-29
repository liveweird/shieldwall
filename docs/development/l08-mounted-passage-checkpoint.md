# L08 Mounted Passage checkpoint

Select **Mounted Passage** in the command scenario picker or open `/?mode=command&arena=mounted-passage`. Prepare each rider and issue **Mount selected rider**. When both riders have boarded, prepare the first crossing and issue **Move**. Issue the opposing move a few ticks later. The selected waiting rider reports `blocked` with reason `occupied` until the crossing and the landing are clear.

`l08-terrain-gates-v10` uses a shallow shifting ford and broad banks. The 0.82 m ford admits a healthy loaded horse and exceeds the on-foot depth limit. A matched 0.96 m ford exceeds healthy mounted clearance. Both hard-clearance controls reject the cross-bank destination and acquire no reservation. The injured-horse profile also detects no viable neck in the 0.82 m ford.

The reservation identifies opposing traversal from each horse's checked route and respects the earlier ready order when both approaches can be staged safely. It keeps the waiting horse at its existing position. The mounted solver continues to check the moving horse's sweeps against terrain and live bodies. Handoff waits until the lead horse's body clears the throat and its remaining path and position clear the waiting horse's landing path. Including that landing check resolved a collision beyond the throat in the first tail-only trial.

| Fixed-seed case | Claim/release ticks | Both moves arrived by | Closest horse-center distance |
| --- | --- | ---: | ---: |
| South ordered first | 57 / 391 | 861 | 6.073 m |
| North ordered first | 57 / 505 | 934 | 2.440 m |
| South Holds inside, then resumes | 57 / 460 | 930 | 6.068 m |

In the Hold case, the south rider stopped in the throat at tick 225. The north horse stayed at its original staging point while the south horse stopped and through its replacement Move at tick 290. The north horse entered after the retained claim released. Both directions and the Hold sequence keep the horses separated by their combined 2.44 m clearance, and all observed moving sweeps traverse valid terrain. Exact replays cover all five variants. Replayed regressions replace the lead Move while its horse is still on the bank. With room for the former lead to brake, the older opposing order gains priority and both arrive. In the original bank placement the new approach keeps the south lead after a fresh route check because reversing priority would leave insufficient staging clearance. Both arrive in that replay as well.

The slice covers friendly singleton mounted groups staging for one natural gate under static mounted terrain geometry. Mixed infantry and mounted contention, multi-gate mounted claims and live structure changes with mounted traffic remain separate from this ruleset. V9 covers a live structure opening and retained infantry ownership in Timber Ford.

Reproduce the recorded scenarios in the tools container with `pnpm exec tsx packages/simulation/src/headless.ts --mounted-passage south-first` and the variants `north-first`, `held`, `on-foot`, and `deep`. The targeted headless tests are in `tests/simulation/mountedPassage.test.ts` and the Worker test is in `tests/browser/mountedPassage.spec.ts`.
