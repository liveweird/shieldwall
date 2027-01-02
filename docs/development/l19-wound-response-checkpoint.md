# Wound Response

Open **Wound Response** and press **1×**. In the first pause at tick 9, the same real flank cut interrupts the defender's prepared spear thrust. The original recovery still ends at tick 27. In the wounded comparison, the panel also shows three additional preparation ticks for a new attack. Resume to tick 27. The next thrust begins there and is due at tick 39. In **Flank cut with interruption only** the same thrust is due at tick 37. The matched **Shield block** comparison has no new wound or temporary penalty.

## Timing and observation

The opt-in `l19-wound-response-v1` rule gives a surviving warrior one short response window after a new qualifying melee wound. In this provisional game model, the wound threshold is the same as the earlier interruption trial. Preparation takes three, two or one extra ticks depending on which ten-tick band the warrior is in when a new strike is committed. A later qualifying wound can renew the window. Simultaneous qualifying wounds yield one window from the first wound in damage order. Recovery retains its original duration after the committed strike. The existing injury, bleeding and morale rules continue to apply.

The temporary interval is visible only to the owner's faction. Inspecting the defender shows both the deadline of the current phase and the extra time that would apply to a new attack at the observed tick. The two values can differ while an attack is already underway. An expiry control submits an ordinary Hill Hold after the first cut. The window ends at tick 39. The previously committed spear still resolves, and the original wound and accumulated blood loss remain. Arrow wounds were outside this trial.

## Verification

Twenty-six focused tests covered the first hit, renewal, simultaneous impacts, phase timing, the post-expiry wound, incapacity and faction privacy. Three new Chromium cases and the three original Wound Interruption cases passed. The four new exports replayed byte for byte. Ten prior Wound Interruption, Bow Wound Interruption, Critical Impact and Shield Recovery traces matched their archived outputs. Logs are under `test-results/l19-wound-response/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --wound-response response expire > response.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < response.json > response-replayed.json
cmp response.json response-replayed.json
```
