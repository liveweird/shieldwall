# L10 Raised Deck ramp checkpoint

Open [Raised Deck ramp](http://127.0.0.1:5173/?mode=command&arena=raised-deck-ramp) or use the [matched stair control](http://127.0.0.1:5173/?mode=command&arena=raised-deck-ramp&connection=stair). Both use the opt-in `l10-overlap-ramp-v1` ruleset. Order the lower walker to Ground and the approach walker to Raised platform at X 0, Z 0. The roof remains pickable. The ramp is a transit support.

The ramp joins the original ground and deck landings at the original grade. Walkers retain the single-file reservation and spend their movement allowance over the true three-dimensional rise. The ground approach uses a point with footprint clearance before reaching the toe. The matched fixtures both arrive at tick 168 on ground and tick 230 on the platform.

The rendered wedge and collision prism have the same endpoints. At Z −5.25 its surface is Y 1.875 m. A horizontal segment at Y 1.82 m intersects the ramp but clears the stair treads. A segment at Y 1.90 m clears the ramp, and at Z −7.5 a segment at Y 1.82 m clears the lower run. Sight, melee contact and arrow collision use the same clipping result.

Use `--raised-deck-ramp ramp` and `--raised-deck-ramp stair` for the matched replays. Logs are `test-results/l10-ramp-focused-final.log`, `test-results/l10-ramp-browser.log`, and `test-results/l10-ramp-verify.log`.
