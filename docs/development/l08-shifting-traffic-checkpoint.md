# L08 Shifting Traffic

Open [Shifting Traffic](http://127.0.0.1:5173/?mode=command&arena=shifting-traffic) from the scenario picker. Prepare and issue the moves for the south line, north line and south followers while paused, then start the clock.

The matched headless fixture uses the same three groups, terrain, and orders under two policies. The leading line marches several meters beyond the exit before reaching its destination.

| Event | V3 arrival handoff | V4 tail clearance |
| --- | ---: | ---: |
| Leading tail clears | 299 | 299 |
| Opposing line may resume | 609 | 300 |
| Opposing line enters | 713 | 404 |
| Reservation releases for the follower | 1148 | 620 |
| Follower enters | 1251 | 723 |
| Last arrival | 1717 | 1189 |

Both runs kept one group in the neck at a time and at least 0.85 m between warriors. In a separate four-group run, the second pair served the earlier queued south followers before the north reinforcements. Replacing the leading order with Hold while its members occupied the passage retained the claim.

The `l08-terrain-gates-v4` ruleset releases a rigid group when every member clears the exit face and the remaining formation footprint stays beyond it. Adaptive passage and reformation retain arrival-based handoffs. The older waiting direction gets priority when staging is feasible. Concurrent same-direction admission remains open.

Pass `--shifting-traffic arrival` or `--shifting-traffic tail` to export the matched headless runs. Both replay byte-for-byte. V1 Narrow ford and V2 Single lane matched the previous revision, and all three V3 control traces matched their archived outputs. See `test-results/l08-v4-metrics.log`, `test-results/l08-v4-replays.log`, and `test-results/l08-v4-verify.log`. Forty-eight targeted tests passed in the full run, and the separately added Hold regression passed. Both shifting drills passed the Chromium Worker test in `test-results/l08-v4-browser.log`.
