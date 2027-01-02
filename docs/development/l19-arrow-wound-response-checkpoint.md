# Arrow Wound Response

Open **Arrow Wound Response** and press **4×** to the first pause at tick 110. Reed's inspected defender has a real right-arm puncture and remains ready with the spear. Press **Engage nearby** in the shared command rail. On the next tick the defender starts the thrust. Its phase ends at tick 126 with wound response and tick 123 under the matched melee-only rule. In both cases the report comes from the friendly defender's own wound.

## Matched trials

Seed `136708` runs the same archer, flight and impact in both comparisons. Hill releases an arrow at tick 91. It punctures the Reed defender at tick 110. The playable defender can see the nearby melee opponent and takes the ordinary order to engage them. The v2 preparation penalty is determined when the attack begins at tick 111. The v2 strike meets the opponent's shield at tick 126. The new response interval clears at 140, and the original wound remains.

A paired authority control starts Engage before the projectile arrives. The scheduled strike keeps its deadline through the incoming wound. The provisional 30-tick interval behaves as in the melee trial. Active wounds, the wound's original damage, arrow flight, and the separate Bow Wound Interruption rule follow their existing paths. Only the fighter's faction receives their temporary response record.

## Verification

Both new exports replay byte for byte. The direct original Wound Response controls match their archived traces, and the bow, melee, critical and equipment traces replay exactly. The live browser cases verify the same puncture, the ordinary Engage order, the two phase deadlines and expiry. Evidence is under `test-results/l19-arrow-wound-response/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --arrow-wound-response response > arrow-response.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < arrow-response.json > arrow-response-replayed.json
cmp arrow-response.json arrow-response-replayed.json
```
