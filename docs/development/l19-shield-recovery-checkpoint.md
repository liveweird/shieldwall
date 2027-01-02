# Shield Recovery

Open **Shield Recovery** from the scenario menu. Press **1×** to reach the first pause at tick 9. The Reed defender has lost their round shield after a real hit to the shield arm. Select **Reed reserve** in the group list, then inspect `reed-stance-reserve-1`. Use **Pick up shield** in the shared command rail. Resume to tick 15 to inspect the pending reach and again to tick 27 to see the shield in the reserve's hand.

The item has ID `battlefield-shield-3` before and during the pickup. At tick 27 it leaves the ground and the reserve's equipment changes to the same Norse round shield. The ground list and inspected kit follow the authoritative transfer. The fitted shield renders in both warrior detail levels.

**Obstructed reach** places a low block in the same hand path. The reserve still sees the shield and receives a blocked-path reason on the disabled button. **Wounded shield arm** gives the reserve an earlier arm injury. The reserve can see and reach the shield but lacks the required control to grip it. Both comparisons preserve the item on the ground.

## Authority and replay

The opt-in `l19-shield-grip-v3` ruleset preserves the original shield ID through drop and recovery. The pickup takes 17 ticks. At submission and throughout the reach the warrior needs a free shield hand, a usable grip, a ready melee state, current visibility, and a clear path within reach. A new wound or physical displacement interrupts the action. The equipment transfer happens after combat for the tick. The active pickup is shown to the warrior's own faction, and hostile equipment visibility continues to use sight.

The fixture qualifies the Norse shield pairing. A cross-culture pickup retains the original shield profile in simulation. The held model still uses the warrior’s kit and cross-culture fitting remains open.

A separate combat test moves the recovered shield back to the ground after a second disabling arm wound at tick 39 and keeps its original ID. Opposing warriors can contest the same visible shield. The first valid claimant to finish equips it, and observers see that equipment change on the completion tick. Thirty targeted tests passed. The three recovery exports replayed byte for byte, and eight Shield Drop and Weapon Recovery traces matched their archived controls.

The exact archive checks cover the successful transfer and both disabled reasons. A separate dev Chromium check sees the fitted shield appear at close and formation distances. Logs are in `test-results/l19-shield-recovery/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --shield-pickup friendly > shield.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < shield.json > shield-replayed.json
cmp shield.json shield-replayed.json
```
