# L10 Raised Deck combat checkpoint

Open [Raised Deck combat](http://127.0.0.1:5173/?mode=command&arena=raised-deck-combat) and issue Shoot visible targets. Use `overlap-layout=ground` for the matched shot below the deck, or `overlap-layout=screened` for the defender directly across the floor. The headless equivalents are `--raised-deck-combat deck`, `--raised-deck-combat ground` and `--raised-deck-combat screened`.

The opt-in `l10-overlap-combat-v1` ruleset uses singleton fighters, faction sight and the existing melee and projectile authority. Both impact paths use the authored slab and stair tread solids. Engage and Shoot are available at rest on the ground or deck. Formation casualty handling and cross-level morale remain open.

| Trial | Verified behavior |
| --- | --- |
| Clear level | Arrows reach a defender on the same level above or below the slab |
| Screened level | The slab hides the opponent while allowing movement below |
| Visible upper defender | A live arrow reaches the underside or edge of the slab before the defender and leaves the defender unwounded |
| Stair treads | A weapon segment and a projectile meet a tread below a clear matched segment |
| Close contact | The blade resolves contact on the same deck while the screened counterpart remains out of reach |

The Chromium case ran the real Worker and observed arrow release and contact. All four earlier movement traces retained their byte identities, and the three combat layouts replayed byte for byte. Logs are `test-results/l10-combat-browser.log` and `test-results/l10-combat-verify.log`.
