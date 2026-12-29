# L10 Raised Deck formations checkpoint

The original Raised Deck replay retained its byte identity. Its ground walker arrived at tick 168 and its deck walker at tick 230. The v2 drill keeps the same deck, stair and dry ground, and matches four-person formations above and below the same horizontal destination.

| Headless drill | Arrival ticks |
| --- | --- |
| `--raised-deck` | 168 ground, 230 deck |
| `--raised-deck-groups` | 33 ground, 33 deck |
| `--raised-deck-stair-groups climb` | 1412 |
| `--raised-deck-stair-groups exchange` | 1412 ascending, 2221 descending |

All four exported traces matched their replays byte for byte. The original Raised Deck trace also matched the revision before this checkpoint. The two formations retain individual slot offsets on the same support. A cross-support move stages the group, crosses one friendly warrior at a time, and reforms by member identity. Hold preserves physical occupancy throughout the stair and landing. A Move during the transfer can change the destination on the currently ordered arrival support. Opposing hostile actors interact through swept body clearance.

The focused suite passed 32 tests across seven files. It covers both friendly order arrangements, keeping a reservation through Hold at the exit lip, diagonally spaced bodies, and a ready group crossing while the other cannot finish staging. Full containerized verification passed 956 tests across 153 files and built the production bundle. Logs are `test-results/l10-stair-reviewed-focused.log` and `test-results/l10-stair-reviewed-verify.log`.

Open [Raised Deck formations](http://127.0.0.1:5173/?mode=command&arena=raised-deck-groups) or [Raised Deck stair exchange](http://127.0.0.1:5173/?mode=command&arena=raised-deck-stair-exchange) from the Movement arena menu. Destination level selects the ordered support. The route preview checks every formation slot for groups resting together and marks the single-file stair passage. The group inspector lists members by current support as a formation crosses.

All four Raised Deck browser cases passed with the real Worker and WebGL in Chromium, covering two formations arriving at the same X and Z, visible mixed stair/ground supports during an exchange, and both eventual arrivals. Log `test-results/l10-ui-browser.log`.
