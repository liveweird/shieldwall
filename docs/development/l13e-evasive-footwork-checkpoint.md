# L13e Evasion Trial checkpoint

Evasion Trial uses the opt-in `l13-evasive-footwork-v1` ruleset. Eligible warriors step only under an explicit Engage order, when they personally see a wind-up and the simulation has a matching strike committed against them. The defender uses the observed attacker's position to pick a lateral direction. The strike's aim and contact segment stay in the melee system.

A warrior can begin a step in the last five ticks before impact, including the impact tick. The step aims for a point 0.58 m away. A blocked preferred side can fall back to the other side. The same terrain queries and swept warrior clearance used by ordinary movement check the proposed step and each increment. The melee system tests the committed segment against the new body position. Missing requires physical separation.

Hold, Move, withdrawal, shieldwall formation and an existing strike retain authority. A fighter that starts an evasive step pauses new melee attacks and local guard turns during an eight-tick recovery window after their last step. The ruleset inherits the earlier stance and local guard rules.

## Load, condition and footing

Readiness supplies the normal movement budget from equipment loading, stamina and wounds. Evasion also uses a provisional burst allowance, and the same terrain profile reduces movement and raises effort on sloping mud. The fixture carries 12 kg of authored armor mass in the loaded case. This mass affects evasive pace and exertion. Armor coverage or absorption is outside this trial.

Exertion uses the real terrain-effort distance of each accepted increment. The tests compare the stamina spent per metre before the strike lands. Armor and mud increase that cost. Reduced stamina and a leg wound shorten the step. The adjacent ally occupies the default dodge side in the flank match and can force a step the other way.

## Matched outcomes

All cases use seed 136986 and the same attack time at tick 11. The stationary Hold control receives a right-leg hit. The light grass defender clears the same committed segment, which the geometry tests against both body positions. The loaded grass defender also clears it. Mud makes the loaded step too short, and the same segment still causes a wound.

| Layout | Load | Lateral step | First strike |
| --- | --- | ---: | --- |
| Level grass, Hold | Light | 0.000 m | Hit |
| Level grass | Light | −0.580 m | Miss |
| Level grass | Armor load | −0.332 m | Miss |
| Sloping mud | Light | −0.437 m | Miss |
| Sloping mud | Armor load | −0.227 m | Hit |
| Close posts | Light or armor load | 0.000 m | Hit |
| Occupied flank | Light | +0.580 m | Miss |
| Occupied flank | Armor load | +0.332 m | Hit |

[Evasion Trial](http://127.0.0.1:5173/?mode=command&arena=evasion-trial) exposes the defender's actual lateral position, stamina and first strike result. Choose the footing, load and starting order, then advance at 1×.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --evasion-trial open light hold </dev/null
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --evasion-trial open light </dev/null
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --evasion-trial poor loaded </dev/null
```

The matched simulation cases replay exactly, and both archived Guard Trial traces match this engine byte for byte. The browser test checks the light grass miss and loaded mud hit through the real Worker. Logs and measurements are in `test-results/l13e-focused.log` and `test-results/l13e-matched-trials.ndjson`. The timing, exertion and load coefficients remain provisional.
