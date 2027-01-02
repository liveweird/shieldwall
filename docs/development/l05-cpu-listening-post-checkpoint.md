# CPU Listening Post

Open **Listening Yard** and choose **CPU listening post** under **Listening drill**. Keep the faction view on Reed and press **4×**. In quiet ground the scout turns from east to south while staying at X 0, Z 5. The final frame reports the scout's new heading, stationary position and **Form in place** assignment. In heavy rain the scout keeps the starting heading and **Hold position** assignment. Both runs end at tick 90. Switching faction shows only the selected faction’s view.

## Matched trials

Both layouts use the same seed and exchange shield hits behind the same storehouse. The observed Hill shield blocks occur at ticks 11, 37, 63 and 89. Reed's scout hears the first quiet clash at tick 11. The CPU submits an ordinary one-person Form order for the observed bearing. The order executes at tick 12 and preserves the scout's position. Later reports from the same direction leave the scout aligned. The corresponding rain run issues no Form order. From Reed's side the hidden opponent produces no visible contact, last-seen marker, shadow caster or target.

The opt-in Listening Post doctrine lets the CPU reorient a steady stationary scout using the scout's own fresh clash report. Sight, urgent reactions and current assignments take priority. The Form order encodes the requested heading and one-person formation width. The original Footsteps and Melee clashes drills keep their existing controls.

## Verification

The Chromium run checks the two headings and unchanged position, the heard report, hidden contacts and the faction switch. Four neighboring hearing browser cases passed with it. Fifty-four focused tests covered doctrine gating, observed bearings, order priority and hidden-source independence. Quiet and rain replayed byte for byte, and seven older Listening Yard traces matched their published outputs. Evidence is under `test-results/l05-cpu-listening-post/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --cpu-listening-post quiet > post.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < post.json > post-replayed.json
cmp post.json post-replayed.json
```
