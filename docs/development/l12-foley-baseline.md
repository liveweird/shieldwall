# L12 combat audio baseline

Native Mac Chrome 159.0.8154.113 played the exact Winter Meadow production build at `a6294e2`. Twelve captures cover the duel, archery drill and mixed skirmish at both camera views and 1×/4×. The capture tapped the existing Web Audio output in an isolated browser profile at 100% in-game volume. The original mix starts at 30%.

| Scene | Overview 1× peak | Overview 4× peak | Close 1× peak | Close 4× peak |
| --- | ---: | ---: | ---: | ---: |
| Duel | 0.038 | 0.068 | 0.066 | 0.116 |
| Archery | 0.061 | 0.061 | 0.150 | 0.150 |
| Mixed skirmish | 0.078 | 0.078 | 0.194 | 0.184 |

The 4× mixed overview recorded 49 shield contacts, 46 impacts and 41 bow releases across 11.98 seconds of active starts. Its peak was within 0.001 of the 1× overview peak. The same six bow releases and twelve shield contacts played at both rates in the fixed archery test. The windows are listening excerpts with differing battle durations.

Raw stereo captures and start counts are in `test-results/l12-foley-baseline/`. The captures document the approved mix and provide a reference for the remaining cue and balance work.
