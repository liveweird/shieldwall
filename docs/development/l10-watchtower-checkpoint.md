# L10 Watchtower checkpoint

The [Watchtower drill](http://127.0.0.1:5173/?mode=command&arena=watchtower) uses the opt-in `l10-tower-v1` ruleset. Six grounded perimeter wall pieces surround an accessible ground room. Enter through the north doorway and use the south stair to reach the fighting deck. Select Ground for the room. Selecting the roof with the battlefield pointer resolves the raised support. The interior and fighting deck share a horizontal footprint.

The same authored wall rectangles determine ground clearance, vision, weapon-segment obstruction, projectile impact, and rendered wall geometry. Walls remain outside the deck and stair footprints. The raised slab and treads use the existing overlap geometry. This checkpoint uses a single stair connection and singleton combat.

The `--watchtower` headless visitor enters the ground room at tick 123 and reaches the platform at tick 813. The exported trace matched its replay byte for byte. The focused run passed 26 tests across six files. The Chromium case entered the room and picked the platform before completing the actual Worker climb.

Evidence is in `test-results/l10-tower-focused.log`, `test-results/l10-tower-browser-final.log`, and `test-results/l10-tower-trace.json`.
