# L19 Critical Impact experiment

Critical Impact is a comparison drill on the `overnight-critical-impact` branch. Its `l19-critical-impact-v1` ruleset classifies a newly committed melee or arrow head cut or puncture when that single wound reaches the existing 0.72 game head-incapacity threshold. This threshold is provisional. The two outcomes share the existing incapacitated phase, equipment drops and battle outcome rules. Starting wounds, accumulated damage and delayed bleeding can produce ordinary incapacity.

## Matched strike

Open the Critical Impact drill with `?mode=command&arena=critical-impact&renderer=webgl`. Choose a **Strike setup**, run at **1×**, then pause when **Defender outcome** appears. The selector restarts the fixture. The three settings share the same seed, defender, prior 0.14 bruise and attacking spear. The rested and fatigued cases change only the attacker's starting stamina.

| Setup | Starting stamina | Fresh puncture severity | Outcome at tick 11 |
| --- | ---: | ---: | --- |
| Rested attacker | 1.00 | 0.721511 | Fatal classification |
| Fatigued attacker | 0.81 | 0.706480 | Incapacitated |
| Rested attacker under the previous rule | 1.00 | 0.721511 | Incapacitated |

All three settings drop the same persistent Norse spear, `battlefield-weapon-3`, at the same tick and position. The experimental record names the fresh wound and its first tick. It appears only in Reed's own-faction observation. Hill observes the normal incapacitated phase. The old ruleset keeps its original observation fields.

## Verification

- All 32 focused headless tests passed, with format, lint, schema drift and strict type checking. Tests cover new wound boundaries, canonical ordering, repeat handling, delayed bleeding, Worker snapshots and exact replay validation.
- All three drill traces replayed byte for byte. Historical Weapon Loss, Shield Grip, Wound Timing and Ranged trace bytes matched the playtest base at `1889764`.
- All three real Worker browser cases passed. They verified the displayed outcome, tick 11, persistent spear ID and reset through the setup selector.
- The matched live arrow case still receives the same 0.506 torso puncture, with either immediate or delayed incapacity. Both outcomes omit the fatality record. Qualifying arrow behavior was exercised directly in the shared damage tests.

Logs and replay comparisons are under `test-results/overnight-2027-01-01/critical-impact/`. The experiment leaves armor interactions, later deterioration, recovery and general adoption open under L19.
