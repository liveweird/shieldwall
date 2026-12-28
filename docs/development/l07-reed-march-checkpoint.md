# L07 Reed March checkpoint

Open [Reed March](http://127.0.0.1:5173/?mode=campaign) and choose **Start Reed March**. Give the wall and reserve Engage orders while the Meadow battle is paused, then advance at 4×. The terminal result is saved to the campaign journal. Return to the hub to see the next battlefield and start the second chapter. Reloading the hub preserves the journal. Restart an interrupted battle from the hub to play that chapter from tick zero.

| Opening commands | Meadow result | Next battlefield | Recorded second result |
| --- | --- | --- | --- |
| Both Reed groups engage | Reed victory at tick 6,808 | Cliff Hamlet | Draw at tick 3,000 |
| Reed holds the starting orders | Hill victory at tick 6,620 | Reedwater Ford | Hill victory at tick 1,975 |

These are actual terminal observations from the existing skirmish scenarios. All four recordings replayed exactly. Both pairs of terminal observations passed through campaign progression and produced journals matching the original outcomes. See `test-results/l07-campaign/qualification.log`, `test-results/l07-campaign/qualification-fallback.log`, and `test-results/l07-campaign/progression.log`.

The focused model and storage tests check branch selection, revision conflicts, stale attempts, duplicate completion, malformed saves, terminal outcome semantics, and storage failure. The browser cases run the Meadow victory and Cliff Hamlet chapters through the actual Worker, reload the finished journal, reject a duplicate or altered battle launch, and recover when storage is unavailable. See `test-results/l07-campaign-tests-final.log` and `test-results/l07-campaign-ui/browser-final.log`.
