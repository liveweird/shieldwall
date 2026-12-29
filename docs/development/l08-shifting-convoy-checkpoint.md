# L08 Shifting Passage Convoy

Open [Shifting Traffic](http://127.0.0.1:5173/?mode=command&arena=shifting-traffic) and choose **Same-direction follower first** or **Opposing line first** from Passage drill. Issue the south line's move while paused. Play briefly at 1× and pause between each remaining order to give the orders distinct ages. The live Chromium Worker tests measured two concurrent groups in the first case and one in the second, with all groups reaching their destinations. The default Tail clearance drill still uses V4. See `test-results/l08-v5-playable-browser-final.log`.

The opt-in `l08-terrain-gates-v5` ruleset can add one compatible same-direction follower to the lead of an opposed shifting-passage reservation. The opposing group must already have staged clear. The follower's installed order must be older than every waiting opposite order, and its route must be aligned through the same gate with at least 1.2 m longitudinal headway. The lead moves first each tick. The passage remains claimed while either group occupies it, and the opposing group resumes only after both tails clear. A newer follower waits for the older opposing line.

Pass `--shifting-traffic serial` or `--shifting-traffic convoy` to compare the same fixture and order times. Pass `--shifting-traffic opposing-first` to issue the opposing order before the follower.

| Headless measure | V4 serial | V5 convoy | V5 opposing first |
| --- | ---: | ---: | ---: |
| Lead enters | 94 | 94 | 94 |
| Follower enters | 719 | 160 | 723 |
| Opposing line enters | 404 | 478 | 404 |
| Last arrival | 1185 | 912 | 1189 |
| Peak groups in the neck | 1 | 2 | 1 |
| Minimum body separation | 0.850 m | 0.783 m | 0.850 m |
| Authoritative tick p95 | 0.576 ms | 0.320 ms | 0.235 ms |

The convoy finished 273 ticks earlier than the matched serial run. The opposing group entered 74 ticks later, after the older follower cleared. Minimum longitudinal headway during simultaneous occupancy was 2.886 m. The timings are one local run with six infantry and do not qualify larger populations. A Hold replacing the lead's active move while both groups occupied the passage kept the opposing group outside.

Pacing ends when the leading formation's entire footprint clears the directional exit. If the lead holds on the bank, the follower can finish the crossing under ordinary collision checks. The opposing line still waits for the follower's physical tail. The previous session stalled in the matched Hold test. See `test-results/l08-convoy-clear-hold-before.log` and `test-results/l08-convoy-clear-hold-final.log`.

A physical heightfield control also qualified the terrain policy for a foot warrior and an unladen dog scout. A loaded dromedary profile could not navigate that same neck. Raising one terrain row into a cross-neck ridge prevented both the infantry and scout profiles from finding a passage. This check covers profile-specific discovery and navigation geometry. Traffic admission still uses infantry.

V1 and V2 reference traces, the three V3 crossing controls, and both V4 traffic traces remained byte-identical. All three new matched runs replayed byte-for-byte. All 54 targeted simulation tests passed. The existing Shifting Crossing and Shifting Traffic drills passed the Chromium Worker suite. See `test-results/l08-v5-final.log`, `test-results/l08-v5-browser.log`, `test-results/l08-v5-replays.log`, and `test-results/l08-v5-metrics.log`.

The V5 paired reservation admits one follower while an opposing group waits. Separate work remains for unopposed convoy admission, several interacting gates, hazards that change traversability, mounted traffic, and dense or population-cap reshuffling.
