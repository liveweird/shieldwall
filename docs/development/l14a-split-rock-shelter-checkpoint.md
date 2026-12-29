# L14a Split Rock Shelter checkpoint

Open [Split Rock Shelter](http://127.0.0.1:5173/?mode=command&arena=split-rock-shelter). From the north, order the ground walker to X 0, Z 0.6 beneath the rock. Use X 5.75, Z 0.6 for the open control. The south ramp connects to the Upper rock shelf, where a second walker can occupy the same X and Z as the walker below.

The slab, ramp and grounded abutments contribute their authored solids to sight and projectile queries. The upper mesh uses the slab's footprint and elevation for picking. The lower close camera looks through the mouth at below-ceiling height. The stone floor and scrub fringe use the Wooded Gorge terrain palette. The roof and ramp use an original layered rock material.

| Approach | Lower arrival tick | Upper arrival tick | Hill contact from Reed |
| --- | ---: | ---: | --- |
| Covered | 119 | 241 | Last seen at tick 109 |
| Open | 175 | 241 | Still visible at tick 750 |

A vertical arrow entering the rock from below hits Y 2.5 m. From above it hits Y 3 m. Both matched shots outside the rock footprint clear. Ground sight through the entrance and sight along the upper shelf remain open.

The opt-in `l14a-rock-shelter-v1` ruleset uses one dry, flat lower passage with rectangular abutments, one slab shelf and one ramp. It uses singleton orders and combat. The scope is a shallow shelter over a dry, flat passage.

The `--split-rock-shelter covered` and `--split-rock-shelter open` traces replay byte for byte. Browser evidence is in `test-results/l14a-browser-final.log`. Focused checks are in `test-results/l14a-focused-final.log` and the full pipeline is in `test-results/l14a-verify.log`.
