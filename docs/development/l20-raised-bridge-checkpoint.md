# Raised Bridge checkpoint

The **Raised Bridge** exercise puts a timber deck and a ford on the same reach. One warrior starts on the southern bank. Select the walker and click the timber deck. After the walker arrives, click dry ground on the north bank. The first Move uses the south ramp and the second uses the north ramp. Click the north bank directly from the start to take the ford. The same two bridge moves work in the other direction. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=raised-bridge&renderer=webgl).

## Measured routes

| Route | Deck arrival tick | North bank arrival tick | Maximum depth |
| ----- | ----------------: | ----------------------: | ------------: |
| Raised bridge | 245 | 495 | 0 m |
| Shallow ford | — | 747 | 0.32 m |

These are the matched simulation runs at seed `130415`. Both finish at X −6 m, Y 0 m, Z 12 m. The bridge run issues the second order as soon as the walker reaches the deck. The exported trace uses a fixed handoff at tick 250. A blocked-ford comparison still lets the warrior go over the bridge in both directions. The original Causeway and Ford exercise retains its distinct two-warrior routes.

The deck is 3 m wide, 10 m long and 0.25 m thick. At Y 2.5 m, it sits above a river with a Y −0.25 m water plane and deep, impassable bed underneath. Each 2.4 m wide ramp reaches a different dry bank. Ground routes use the heightfield, clearance and wading rules. A deck route chooses a legal ramp based on ground travel and the 3D ascent or descent. The authored observations project the same solids for player sight and supported route preview.

Sight and projectiles clear the space under and above the deck, and contact the deck within its thickness. A downward arrow above the bridge hits Y 2.5 m and one outside it hits the water. Raised Bridge uses the `l20d-bridge-v1` ruleset. This first fixture handles one walker per group and one ramp per move order. Formation traffic and a single order that spans both ramps remain follow-up work.

## Verification

- Nine authority tests covered both directions, the blocked-ford control, independent use of the two ramps, interruption and reversal, sight and arrow contact, a bleeding warrior on the dry deck above water, and exact replay.
- Geometry tests checked terrain leg costs, clearance and supported transitions. An independent review added a regression rejecting water at or above the deck and corrected waypoint rendering along the ford.
- The browser picked the deck at its measured Y, passed through both ramps and checked the dry footing in close inspection. The ford test observed water depth while crossing and reached the same north bank. The ford case used 1× on retry to observe the depth before the warrior left the river.
- Both exported traces replayed byte for byte. The original Raised Deck, Raised Deck Ramp and Single Lane Ford traces also remained byte-identical. Logs and captures are under `test-results/overnight-2027-01-01/raised-bridge-{authority,geometry,integration}/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --raised-bridge bridge > bridge.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --raised-bridge ford > raised-ford.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < bridge.json > bridge-replayed.json
cmp bridge.json bridge-replayed.json
```

## Formation crossing

Open **Raised Bridge formation**, select the two warriors and click the north bank on the battlefield. The two Reed warriors take the south ramp, cross the deck, and descend the north ramp under one Move order. They re-form at X −6.5 and −5.5, Z 12. The two-person fixture uses the `l20d-bridge-companies-v1` ruleset and supports Move and Hold. Larger formations remain open.

Each warrior follows a supported path and can wait for an occupied ramp or landing. Hold preserves the current support, and a new Move starts from each warrior's actual location. The route preview shows the ramp even when the other warrior is still on the bank.

The northbound Rapier trace arrived at tick 779 and replayed byte for byte. The original bridge and ford exports also matched their baseline files. Focused checks covered both directions, Hold and resume, an occupied far-bank slot, and rejection when only one destination slot fits. All three bridge browser cases passed with the real Worker. Logs are in `test-results/raised-bridge-formation/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --raised-bridge-company < /dev/null > bridge-company.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < bridge-company.json > bridge-company-replayed.json
cmp bridge-company.json bridge-company-replayed.json
```

## Ordinary battlefield movement

Ordinary primary clicks pick the raised deck and the far bank. One Move carries the two-warrior rank across both ramps. Ground waypoints still guide both routes in Causeway and Ford. The Field briefing describes each route. Five focused browser cases passed on the extracted game files, and ten standard browser cases passed on the final archive. All five headless replays matched exactly. The full verification ran 1,528 tests and the local preview served all 139 game files with matching hashes. [Bridge and Ford prerelease](https://github.com/liveweird/shieldwall/releases/tag/bridge-and-ford).

## Six-warrior rank

Open **Raised Bridge rank**. Select the Reed rank and click ground on the far bank at X −6, Z 14. The ordinary Move carries the six warriors onto both ramps in single file and reforms them across six slots on the far bank. The route preview and order check use the same per-warrior routes and landing footprint. The deck cannot hold the full rank. The request to settle at Z 12 also leaves too little room for the outer warriors to pass their teammates.

The northbound rank arrived at tick 2,046. Both directions passed the individual support and elevation checks, including all 15 pair sweeps per tick. The two ramps each hosted at most one warrior of the rank at a time, and different supports could be occupied concurrently. The final bank positions range from X −8.5 to −3.5 at one-metre intervals.

A held rank resumes from its actual supports when the player reissues Move. A watcher standing in the outer receiving slot keeps the rank from reporting arrival. When the watcher clears the slot, the original Move finishes. All three archived two-warrior v2 controls match byte for byte. The six-warrior rank uses one direct destination per Move.

## Six-warrior bank waypoints

Open **Raised Bridge rank waypoints**. Queue ground stops on the banks, or plan a route with X −6, Z 14 followed by X −6, Z −14. All six warriors settle into rank at the north bank before the return leg starts. The original Move keeps its identity as the first waypoint is consumed.

The preview checks the next leg from the six slots at the earlier stop. A direct crossing from the south cannot finish at Z 12. The same Z 12 stop is reachable after settling at Z 14 on the north bank. Removing the earlier stop makes that route unsafe and preserves the existing queue. The deck remains too narrow to receive the rank.

Ordinary Hold clears the queue. An occupied receiving slot delays the next leg until the watcher moves away. The queued and planned round trips passed the support, ramp-capacity and all-pair sweep checks. Both replay exactly, and five archived v2 and v3 controls match byte for byte.
