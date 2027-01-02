# M4 Cliff Hamlet checkpoint

Cliff Hamlet is a 12 versus 12 Norse skirmish against the Hill CPU. Four cottages frame the lower muster. A tower marks the upper courtyard. Select **Reed wall**, enter X 0, Z 10 while paused and choose **Issue move**. Resume at 1× or 4×, then use **Overlook** to follow the route or **Close inspection** to inspect a selected warrior.

## Terrain and simulation

The 48 × 56 m arena uses the existing one-metre terrain lattice. A 3 m central corridor climbs 8 m over an 18 m run. The rank has space at the foot to form a column and room at the top to form a line. The steeper flanks block direct crossing. Terrain samples determine footing and eye elevation. The camera reads the same triangulated surface, and enemy figures come from the player faction's observation.

The cottage and tower exteriors derive from known obstacle footprints, base elevations, and heights. Flat roof caps fill the same blocking shape used by sight and movement. A mesh-ray test checks the roof surfaces at the corners and center of each building. The scenario uses the existing weather, perception, and movement ruleset and leaves its replay contract intact. The [L10 backlog](../../tasks/todo.md) covers enterable floors, stairs and overlaid paths.

## First arena art pass

The lower hamlet has thatched, timber-framed cottages, a boarded utility shed, stone footings and doors facing the branching lane. The upper tower has courses of weathered masonry, arrow slits and a detailed crown. Textured ground, grass clumps of varied height and a woodland apron extend the landscape past the playable valley. Only nearby woodland casts the new tree shadows. The cottages and tower retain their five original collider volumes and the roadway follows the existing pickable heightfield.

The browser check captures Overlook and Close inspection and issues the climb order through the Worker. Headless checks compare the visible roofs and ground picking against the authoritative geometry, then verify the route, sight and formation transitions. The larger hamlet layout with additional physical props and the other sites are tracked under [arena worldbuilding](../../tasks/todo.md#l20-arena-worldbuilding).

## Characters and levels of detail

The original Norse kit adds more distinct spearheads, bearded axes, round shield rims, bows, quivers, and leader cloaks. Reed uses teal and ochre. Hill uses oxblood and blue-grey. Both factions retain the 20-joint rig, 12 animations, equipment dimensions and low-detail body batching.

| Model detail | Triangles per asset | File size per faction |
| --- | ---: | ---: |
| High | 5,120 | 382,620–382,628 bytes |
| Low | 1,674 | 205,972–205,976 bytes |

Two containerized generations produced identical files, and the asset validator reported zero errors and warnings. [Asset provenance and loader contract](../../public/assets/README.md).

## Reproduce the checks

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --build --rm browser pnpm test:browser \
  tests/browser/cliffHamlet.spec.ts tests/browser/warriorArt.spec.ts tests/browser/arenaArt.spec.ts
docker compose run --build --rm -T tools \
  pnpm exec tsx packages/simulation/src/headless.ts --cliff-hamlet > cliff-hamlet.json
docker compose run --build --rm -T tools \
  pnpm exec tsx packages/simulation/src/headless.ts --replay < cliff-hamlet.json > cliff-replayed.json
cmp cliff-hamlet.json cliff-replayed.json
```

The movement trace freezes the Hill defenders' orders and disables their CPU so the same move can be measured through the mouth of the path and into the courtyard. The rank compresses at tick 1, traverses from tick 226, and starts reforming at tick 995. It arrives at tick 1,105 with all six warriors at 8.6 m elevation. The line-of-sight tests cover the cliff, the western crest, a lower cottage and the tower, alongside clear control rays.

The browser test uses the real Worker and live Hill opponent, checks that changing camera scale preserves the paused sight picture, then sends the first climb order. It retains paired overview and approach screenshots in the Playwright output. The seed 130221 headless skirmish uses the same Reed opening against the normal Hill CPU. Hill issued 23 orders, eight warriors sustained wounds, and the battle drew at the 3,000-tick time limit. Both Cliff Hamlet traces and six earlier Flanking and Cover Route traces replayed byte-for-byte.

To reproduce the camera workload, serve the production image on port 4173 and run the qualifier from the Playwright container. It loads a separate 100 versus 100 muster into Cliff Hamlet, keeps the normal faction sight rules, and samples display frames after both detail levels settle at tick zero.

```sh
docker compose --profile preview up --build -d preview
docker compose run --build --rm -T \
  -e SHIELDWALL_QUALIFICATION_BASE_URL=http://preview:8080 \
  browser pnpm exec tsx scripts/qualification/cliffHamletFrames.ts
```

For Mac GPU measurements, mount an isolated host Chrome profile's `DevToolsActivePort` file read-only and set `SHIELDWALL_QUALIFICATION_CDP_PORT_FILE` to its container path. Set `SHIELDWALL_QUALIFICATION_BASE_URL` to the preview's host URL so Chrome can reach it. The Playwright driver stays in Docker and reports the graphics adapter and actual drawing buffer. Set `SHIELDWALL_QUALIFICATION_MAX_P95_MS=33.3` to enforce the provisional 30 fps display frame target used for the native reference runs.

On Apple M5 Max with Chrome 159 and WebGL 2, the 1244 × 892 canvas met the 33.3 ms target in both six-second samples. All 200 warriors were visible to Reed at both camera scales. These are paused camera measurements. [Raw frame report](benchmarks/m4-cliff-hamlet-frames-mac.json).

| Camera | High / low detail warriors | Frame p50 | Frame p95 |
| --- | ---: | ---: | ---: |
| Overlook | 0 / 200 | 16.7 ms | 25.1 ms |
| Close inspection | 24 / 176 | 8.4 ms | 16.7 ms |
