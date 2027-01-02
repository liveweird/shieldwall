# L19 Critical Impact

Open **Critical Impact** and resume. Playback pauses at the tick-11 strike. Select a different **Strike setup** to restart the comparison. The three setups use the same positions, seed, defender, attacking spear and prior 0.14 head bruise. The fatigued attacker starts with less stamina.

| Setup | Starting stamina | Fresh head puncture | Defender outcome |
| --- | ---: | ---: | --- |
| Rested attacker | 1.00 | 0.721511 | Fatal |
| Fatigued attacker | 0.81 | 0.706480 | Incapacitated |
| Rested attacker under the previous rule | 1.00 | 0.721511 | Incapacitated |

All three defenders leave their group’s active roster at tick 11 and drop `battlefield-weapon-3` at the same position. The opt-in classification records the first newly committed melee or arrow head cut or puncture to reach the original provisional 0.72 game threshold. The own-faction record identifies the specific wound and tick. The Combat log and terminal result show distinct fatal and incapacitated totals for the faction being viewed. Ordinary enemy contacts use their observed combat phase.

All three traces replay exactly. Four historical Weapon Loss, Shield Grip, Wound Timing and Ranged traces match the pre-port bytes. The matched earlier arrow puncture against the torso produces immediate or delayed incapacity under the same damage sequence. See the [earlier classification experiment](https://github.com/liveweird/shieldwall/blob/0bf6d0f/docs/development/l19-critical-impact-checkpoint.md) for the original boundary checks.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --critical-impact fatal < /dev/null > critical-impact.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < critical-impact.json > critical-impact-replayed.json
cmp critical-impact.json critical-impact-replayed.json
```
