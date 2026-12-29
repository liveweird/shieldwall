# L08 Shifting Crossing checkpoint

Open [Shifting Crossing](http://127.0.0.1:5173/?mode=command&arena=shifting-crossing). Prepare the two orders while paused, preview each route and let the friendly lines exchange banks through the shifting neck. The ford has broad mouths and its traversable center moves laterally along the passage.

The matched layouts keep the same forces and orders. In the shifting layout the two lines arrive at ticks 391 and 758. In the straight layout they arrive at ticks 364 and 687. In the blocked layout both movements report no route at tick 1. All three traces replay byte for byte.

The detector checks the whole route for the traversal footprint and gives one friendly claim to the physical passage in both directions. The checked spine can compete with the normal route by traversal cost. A group that halts inside retains its physical claim. Staging applies only to the recorded move, so a yielding group's new Hold or independent movement can take effect.

Four lines with eight moving warriors completed at tick 1809 with peak occupancy of one group. The closest recorded spacing was 0.7856 m and the simulation tick p95 was 2.574 ms for that fixture. This covers sequential traffic through an unbranched infantry passage. Mixed profiles, repeat contention, denser interleaving and population-cap performance require their own trials.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --shifting-crossing shifting
```

The browser exercised the real Worker and both routes. Forty-six focused tests, strict type checking, targeted lint and contract drift passed. The two existing Shallow Crossing browser cases passed as well. See the L08 worktree's `test-results/l08-review-complete.log`, `l08-review-browser.log`, `l08-v3-throughput.log` and `l08-review-replays.log`.
