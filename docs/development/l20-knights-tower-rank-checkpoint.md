# Knight’s Tower rank

The six-warrior rank visits the courtyard, ground room and fighting deck before returning to the courtyard. It starts as two files of three, with 0.9 m between neighboring slots. The two Hill sentries stand along the east edge of the deck, leaving the stair staging area clear. The courtyard and room use their existing north openings. The south stair handles the rank in single file in both directions.

Select **Knight’s Tower rank** in Scenarios and use **Issue move** at each destination. Wait for the formation to arrive before giving the next order. The shared destination level distinguishes the deck from the room and courtyard. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=knights-tower-rank&renderer=webgl).

| Stage | Destination level | X, Z (m) | Arrival tick |
| --- | --- | --- | ---: |
| Courtyard | Ground | 0, 7 | 182 |
| Tower room | Ground | 0, 0.6 | 307 |
| Fighting deck | Raised platform | −0.75, 0 | 4,511 |
| Return | Ground | 0, 7 | 8,651 |

## Verification

The rank uses at most one stair occupant at a time. At each arrival all six recover their two-file formation on the selected level. The simulation checked continuous body clearance against the walls, 129,765 Reed–Reed sweeps and 103,812 Reed–Hill sweeps. Both development and production Chromium reached the four arrival ticks through ordinary Move. The new trace replays byte for byte, and the original two-warrior tower trace matches its archived version. Evidence is under `test-results/l20-knights-tower-rank/`.

The six-warrior control kept the sentries in the original two-warrior positions. The rank reached the fighting deck on the same tick and reported occupied staging at tick 4,792 after the return order. No member entered the stair by tick 9,511. The staging comparison used the same six Reed warriors and the same four moves.

## Guarded deck

Select **Guarded staging** under **Deck guards** to play with the sentries in their original positions. Use the same first three destinations. Once the rank arrives on the fighting deck, issue a Move to X −0.75, Z −1.5 on **Raised platform**. Wait for arrival, then issue the ordinary return Move to X 0, Z 7 on **Ground**. If the direct order has already been blocked, restart Knight’s Tower rank and include the staging stop. [Guarded staging preview](http://127.0.0.1:4173/?mode=command&arena=knights-tower-rank&tower-guards=guarded&renderer=webgl).

The staged move reached the south deck at tick 4,540. All six then descended single file and arrived in the courtyard at tick 8,593. The guard positions stayed fixed. The successful trace checked 128,895 friendly pair sweeps and 103,116 friendly–guard pair sweeps. Both guarded variants passed the real Worker browser and exact replay checks. Evidence is under `test-results/l20-knights-tower-staging/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --knights-tower-rank-guarded direct > tower-direct.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --knights-tower-rank-guarded staged > tower-staged.json
```

## Clear staging replay

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --knights-tower-rank > knights-tower-rank.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < knights-tower-rank.json > knights-tower-rank-replayed.json
cmp knights-tower-rank.json knights-tower-rank-replayed.json
```

## Recover after blockage

Choose **Guarded recovery** under **Deck guards**. Enter the tower by the same four ordinary Move destinations. On the fighting deck, try **Ground**, X 0, Z 7 directly. The guards cause the descent to report **blocked · occupied** at tick 4,792, while all six Reed warriors remain on the raised deck. Order a Move to **Raised platform**, X −1.75, Z −1.50. The company reforms on the deck by tick 5,233. Retry the courtyard destination and the same two-file formation arrives at tick 9,394.

This drill uses `l10-tower-companies-v2`. Recovery is available only while every surviving member is on the transfer's source support and the group has yet to begin its clear reserved approach. Once that approach begins, the command rail explains why a move back to the source support must wait. In the verified retry that boundary is tick 5,753, just before the first stair admission at 5,754. The original pair, clear rank and Guarded staging drills continue to use their earlier ruleset.

The fixed-seed path checks covered 140,910 friendly pair sweeps and 112,728 friendly/guard pair sweeps, with a maximum of one stair occupant. Replay the recovery with `--knights-tower-rank-guarded recovery` in the headless runner.
