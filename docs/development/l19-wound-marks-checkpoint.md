# L19 wound marks checkpoint

The first wound feedback uses a small garment mark on the affected body region. Its intensity uses the existing bleeding rate and follows the friendly warrior’s animated joint when changing camera detail. Cuts and punctures contribute marks. Blunt and burn wounds keep their existing mechanical effects. Enemy render contacts carry no exact wound details.

Open the **Wounded line** in Ridge and Fence. Inspect `reed-wall-2` and switch between **Overlook** and **Close inspection** while paused. The left-arm mark follows the figure. The existing right-leg blunt wound shows in inspection without a cut mark. Choose **Intact line** to restart with a clean model. In the weapon-loss grip drill, inspect `reed-stance-defender-1` and advance the battle to see a new right-arm mark after the arm injury. [Wounded line](http://127.0.0.1:4183/?mode=command&arena=ridge-fence&line=wounded&renderer=webgl) · [Weapon-loss drill](http://127.0.0.1:4183/?mode=command&arena=weapon-loss&weapon-layout=grip&renderer=webgl).

Two NullEngine tests exercised the fitted Green Pike arm at both details, joint movement, intensity, incapacitation, clean replacement and disposal. Both browser cases passed, including a clean tick-zero restart and a later injury. The first browser run exhausted the browser’s 250-entry resource timing buffer before discovering the renderer module. The retry raised the buffer and kept the render assertions. The original ranged and mixed ranged traces were byte-identical after sharing the bleeding-rate calculation. Logs are under `test-results/overnight-2027-01-01/l19-wound-marks/` and `test-results/overnight-2027-01-01/combat-candidate-checks/browser-wounds-retry.log`.

## Ground trails

The renderer also shows spots where observed friendly warriors bleed while standing or moving. The battle records those positions every six ticks, before fresh damage is applied. A moving warrior can leave a new mark after 0.20 m. A stationary warrior refreshes the same spot every 60 ticks. The history retains up to 256 marks per faction for 360 ticks. Bleeding on a level deck uses the warrior’s actual elevation. The first implementation covers dry footing and omits submerged feet, stairs, ramps, mounts, and transport seats.

The Worker requests the active faction’s complete snapshot. Switching faction or restarting replaces the trail. The same battle has the same marks at an equal tick across 1×, 2× and 4×. The renderer uses one bounded mesh, fits each ground spot to measured terrain and fades the pigment in battle time. Marks dry for 180 ticks and fade over their final 120 ticks. The default headless trace preserves its original observation fields.

Nine new authority tests covered private capacity, snapshot detachment, a fresh cut, incapacity, dry deck elevation, stair and water suppression, and the same paused or advancing ticks through the Worker. Five renderer tests covered shape, fading, same-tick reset and a terrain crease. The visual smoke sampled a pixel through fresh, faded and cleared states. The Ridge and Fence browser run showed the trail appearing as the wounded line moved, persisting through a paused camera change, and clearing on a clean restart. Twenty-three prior traces replayed byte for byte. Evidence is under `test-results/overnight-2027-01-01/l19-wound-trails/` and `test-results/overnight-2027-01-01/l19-ground-view/`.

The full L19 task also covers immediate death, more disabling wounds and the associated grip and equipment behavior.

## Wound Timing drill

The **Wound Timing** drill compares two defenders in the same encounter. Both start with an authored blood loss of 41.910% and a prior blunt torso injury. The heavier bruise has severity 34%. The lighter bruise has severity 28%. Both then take the exact same torso cut at tick 9. These are provisional game fixture values.

| Earlier bruise | New cut tick | Incapacity tick | First ground spot | Spear drop |
| -------------- | -----------: | --------------: | ----------------: | ---------: |
| Heavier | 9 | 9 | — | 9 |
| Lighter | 9 | 27 | 12 | 27 |

The heavier injury reaches the existing regional trauma rule at impact. The lighter injury remains active until the existing blood-loss rule incapacitates the defender. Both drop their original spear with identity `battlefield-weapon-3`. The timing panel reads the friendly defender and observed contacts after the group no longer contains that warrior. The bleed and drop rules come from Weapon Loss. The death, pain and shock proposals remain open under L19.

Start at 1× and read the impact and incapacity ticks. Change **Earlier injury** to restart the comparison. [Heavier prior bruise](http://127.0.0.1:4186/?mode=command&arena=wound-timing&timing=immediate&renderer=webgl) · [Lighter prior bruise](http://127.0.0.1:4186/?mode=command&arena=wound-timing&timing=delayed&renderer=webgl).

Seventeen tests passed for the matched drill, blood trails and existing weapon loss. Both tick-60 headless traces replayed exactly. Both browser tests showed the same impact time, the matched incapacity ticks and spear, and a clean restart. Evidence is under `test-results/overnight-2027-01-01/wound-timing/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --wound-timing immediate
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --wound-timing delayed
```

## Shield Grip drill

The **Shield Grip** drill compares one fixed strike across three cases at seed `136601`. Under the opt-in rule, an injured shield arm needs at least 40% current shield control to brace. A weaker arm still holds the same shield in its normal free-held position. The test compares the same existing disc and body geometry and leaves the carried load unchanged.

| Shield arm and rule | Starting hold | Contact at tick 9 |
| ------------------- | ------------- | ----------------- |
| Uninjured arm, new rule | Braced | Shield block |
| Injured arm, new rule | Held unbraced | Right-leg hit |
| Same injured arm, original Weapon Loss rule | Braced | Shield block |

A centered strike in the injured case still hits the held shield. A separate authority check adds the impairment during an existing wind-up and confirms that the brace changes before contact. The existing Weapon Loss shield behavior persists in its four historical layouts. This fixture qualifies brace loss. Persistent shield release and pickup remain part of the wider L19 work.

Open the **Shield Grip** drill, compare **Shield arm** choices, and inspect the same defender at both camera distances while paused. Run at 1× to see the first contact in the comparison panel. [Shield Grip preview](http://127.0.0.1:4189/?mode=command&arena=shield-grip&renderer=webgl).

Thirty-eight focused and neighboring authority tests passed. All three mode traces replayed exactly and all four historical Weapon Loss traces matched byte for byte. All three browser cases showed the retained physical shield and the matched contacts, with the correct pose at both detail levels. Schema drift, scope lint, strict type checking, and the production build passed. Evidence is under `test-results/overnight-2027-01-01/shield-grip/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --shield-grip healthy
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --shield-grip injured
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --shield-grip legacy
```

## Matched arrow puncture

A headless ranged trial fires the same shot against two defenders with the same starting blood loss of 41.910%. The only difference is the severity of an earlier nonbleeding torso bruise, 40% versus 39%. Both arrows release at tick 91 and make the identical torso puncture of severity 0.506 at tick 96. The larger bruise causes immediate incapacity at impact without a new ground mark. The lighter one leaves the spear equipped, produces the first faction-private ground mark at tick 102, and incapacitates the defender at tick 124 as blood loss crosses 42%.

Both traces and terminal observations replay byte for byte. The original ranged ruleset and damage values govern this test. It measures incapacity and the own-faction mark from the actual puncture. Equipment loss, fatal injury and browser rendering for an arrow wound remain separate checks. Run `pnpm exec vitest run tests/simulation/arrowWoundQualification.test.ts` in the tools container to repeat it.

## Shield Drop trial

Open **Shield Drop** and choose a trial comparison. The injured flank trial applies the same deterministic left-arm hit as the initially healthy and retained-shield comparisons. A fresh disabling wound below the existing 40% shield-control threshold drops the shield in the new trial. The warrior retains the sword and loses the shield’s carried mass and protection. The field observation reports a single persistent shield at its drop position when that point is visible.

| Trial | First contact | Shield after contact |
| --- | --- | --- |
| Injured arm on the flank | Left-arm hit at tick 9 | One shield drops |
| Injured arm behind the shield | Shield block at tick 9 | Shield stays held |
| Initially healthy arm on the flank | Same left-arm hit at tick 9 | Shield stays held |
| Injured flank under the previous rule | Same left-arm hit at tick 9 | Shield stays held and unbraced |

The observed shield disappears from the hand at both camera distances and remains on the ground through pause. A later centered attack can reach the warrior’s former shield coverage without a shield interception. A shield stowed on an archer’s back keeps its mass and rear protection through an actual left-arm wound and subsequent switch to melee. The simulation assigns shield IDs at setup, so an earlier unseen drop cannot affect a later visible shield’s identity. Shield pickup stays in the L19 backlog.

## Leg Wound trial

Open **Leg Wound** and play the opening. The Worker pauses at the tick-9 contact, even at 4×. Issue the preset Move to X0/Z−6 while paused, then resume. Changing **Opening strike** restarts the scenario with the same defender, seed, equipment and route. The attacker lands either the flank cut or the centered shield block.

| Opening contact | Move executes | Arrival | Travel | First step speed |
| --- | ---: | ---: | ---: | ---: |
| Left-leg cut, severity 0.586747 | 10 | 147 | 138 ticks | 1.318 m/s |
| Shield block | 10 | 120 | 111 ticks | 1.629 m/s |

Both defenders stayed steady and reached the six-metre destination with no additional wounds. In the exact trace, the fresh cut produced 23 faction-private ground marks and 0.729% blood loss at arrival. The shield-block trace had zero marks and blood loss. Both replays matched byte for byte. The comparison uses the existing Engagement Stance ruleset and ordinary Move speed and damage calculations.

## Wound Interruption trial

Open **Wound Interruption**. Playback pauses at tick 9 for the incoming strike, at tick 11 for the scheduled spear contact and at tick 27 for the next wind-up. The three comparisons let the player inspect the same timing from close and formation views.

The **Flank cut with interruption** and **Flank cut under the previous rule** trials apply the same left-leg cut of severity 0.586747 at tick 9. Both spear wind-ups started at tick 1 with their strikes scheduled at tick 11. Both spent the same stamina. Under the trial rule, the wound interrupts the pending strike and keeps its original recovery deadline. Under the previous rule, the spear makes a shield contact at tick 11. The **Shield block** control likewise completes the pending spear strike. Both rules can start another wind-up at tick 27.

The opt-in game rule uses a provisional 0.50 threshold for an individual newly applied melee injury to a surviving fighter still winding up. A 0.448239 test wound left the pending strike intact. Two strikes that resolved on the same tick remained committed even with a qualifying 0.638905 wound. The visible interrupted recovery shows a hit reaction followed by an ordinary stance or gait. The three drill replays matched byte for byte.

## Wound Morale trial

Open **Wound Morale**. Playback pauses at the tick-9 strike and again at tick 29 to show the defender’s response. The two flank trials use the same positions, equipment, seed and strike. The defender’s starting morale is the only gameplay setting that changes between them. The third comparison keeps the lower starting morale and puts the shield in the path of the strike.

| Comparison | Morale just before and after the strike | State after contact |
| --- | --- | --- |
| Low morale, flank cut | 0.298792 → 0.181256 | Routing |
| Steady morale, flank cut | 0.698792 → 0.581256 | Steady |
| Low morale, shield block | 0.298788 → 0.298636 | Shaken |

Both flank strikes cause the same 0.586747 left-leg cut and the same absolute morale loss. The routing defender stays in the group under Hold and leaves its ordered movement roster. It retreats more than 0.8 m by tick 29 without a command. Both controls hold position. All four warriors remain conscious in every run. The same Engagement Stance rules govern all three cases, and all three replays match byte for byte.

## Bow Wound Interruption trial

Open **Bow Wound Interruption**. Two archers 28 m apart use ordinary Shoot orders. Hill releases at tick 91 and pierces Reed’s left arm at tick 110 with severity 0.506798. Playback pauses at the hit, the planned tick-120 release and the end of the interrupted recovery at tick 140.

| Reed comparison | First Reed release | Observed outcome |
| --- | ---: | --- |
| Left arm, interruption | — | Bow control falls from 0.598258 to 0.343262. Reed keeps three arrows and starts a fresh draw at 140. |
| Right arm bruise | 120 | The same fresh wound leaves 0.498849 bow control. Reed completes the draw. |
| Left arm, previous rule | 120 | The same bruise and puncture allow the scheduled release under the previous rule. |
| Release on the hit tick | 110 | The due shot releases and travels through the impact tick. |
| Arrow in flight before the hit | 109 | The earlier shot remains in flight while Reed reacts to the hit. |

The opt-in rule cancels a held draw or aim when the newly committed arrow wound to the arm brings viable bow control below a provisional 0.40 threshold. It keeps exertion spent, the Shoot order and ammunition, and uses the existing 30-tick recovery. The pose shows a visible hit without a release for the interrupted draw. A visible same-tick release still shows its proper contact pose. The five comparisons replay exactly.
