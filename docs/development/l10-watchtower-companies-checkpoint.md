# L10 Watchtower companies checkpoint

Open [Watchtower companies](http://127.0.0.1:5173/?mode=command&arena=watchtower-companies) for the opt-in `l10-tower-companies-v1` ruleset. Send the Reed company to Ground at X 0, Z 0.6 to enter the north doorway or to Raised platform at X −0.75, Z 0 for an open position on the fighting deck. The deck defenders occupy other slots. The stair uses the same authored geometry as the singleton Watchtower.

Melee, shooting and rallying apply while the members share a resting support. Leadership, companions and morale pressure use three-dimensional distance within the current support. A member that temporarily loses movement agency pauses its group's active route while morale resolves.

Incapacitation removes the casualty's active support assignment, releases its stair reservation, and increments the surviving group's revision. A survivor can continue a mixed transfer from the position it actually occupies. A same-level order recomputes from the surviving footprint. A body can still obstruct the stair physically after its reservation is released. The simulation also accepts an empty observed support roster after total casualties.

The `--watchtower-companies` drill arrives on the fighting deck at tick 1505. Nine L10 traces replay byte for byte, and eight earlier movement, combat and tower snapshots retain their original bytes. Tests cover a shared bow order, morale across the stair support boundary, casualties on both sides of that boundary, total casualties, and a completed move during a later morale loss.

The bounded tower uses a stair. A ramp requires a sloped solid to share between movement, sight and projectiles. Logs are `test-results/l10-tower-companies-focused-final.log`, `test-results/l10-tower-companies-browser-final.log`, and `test-results/l10-tower-companies-verify-final.log`.
