# L13g Mounted Charge

Mounted Charge adds an opt-in `l13-mounted-charge-v1` ruleset to the existing mounted controls. The board distinguishes approach speed, mass in motion and the rider's ability to control the weapon at physical contact. Mounting, charge movement, ordinary weapon resolution, rider condition and independent horse condition all use the existing simulation.

## Reproduce the drill

Open [Mounted Charge](http://127.0.0.1:5173/?mode=command&arena=mounted-charge). Use **Mount horse** and start the clock. Once the rider is seated, enter the displayed marker coordinates, select **Charge**, and choose **Confirm charge destination**. **Approach** and **Rider load and condition** change the matched setup and start a fresh run. The calibration panel shows the contact outcome and measurements from a qualified body hit. The fixed-tick headless trials receive Mount at tick 0 and Charge at tick 30. The same timing in Chromium reproduced the ballast contact at tick 175 and the stationary blocked approach through tick 240.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --mounted-charge open ballast >test-results/l13g-ballast.json
docker compose run --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay <test-results/l13g-ballast.json
```

The matched approaches are `open`, `short`, `shield` and `blocked`. Rider variants are `standard`, `ballast` and `strained`.

## Contact calibration

Speed is sampled from the actual canter, aligned to the impact point, and must be at least 3 m/s with a facing error within π/10. Effective moving mass uses a provisional 360 kg horse plus the actual rider, equipment and authored carried load. Rider weapon control comes from the existing equipment and condition system. The normalized charge contribution multiplies aligned speed by a mass scale and a separate rider control scale, with a maximum of 0.22 severity. These are game calibration parameters. The existing first geometric contact determines whether a weapon hits a body or encounters clearance geometry, a shield or empty space. A correctly aligned canter adds severity only after a physical body hit. Factions can view normal witnessed contact events and only the rider's side receives the charge measurements.

An active calibrated canter projects the release point from current movement. If its rolled aim is out of weapon reach at that point, the rider tries a torso aim with the same dispersion or waits for a new opening. Weapon contact at release still uses the actual committed ray. Shield interception, obstruction and a target stepping clear can prevent a body hit. With Charge received at each tick from 25 through 80, all 168 open trials across the three rider variants reached a boosted first hit. The original tick 30 measurements below still apply.

| Matched case | First rider contact | Speed (m/s) | Moving mass (kg) | Weapon control | Severity bonus |
| --- | --- | ---: | ---: | ---: | ---: |
| Open, standard | Torso, tick 171 | 4.677 | 438.35 | 0.929 | +0.157 |
| Open, 38 kg ballast | Head, tick 175 | 4.459 | 476.35 | 0.929 | +0.162 |
| Open, strained arm and stamina | Torso, tick 172 | 4.677 | 438.35 | 0.615 | +0.129 |
| Short, standard | Torso, tick 81 | 2.752 | | | |
| Front shield, standard | Shield, tick 171 | 4.677 | | | |
| Blocked, standard | No contact through tick 240 | 0 | | | |

At the same measured speed the strained rider contributed less than the standard rider. Ballast had greater effective mass despite reaching contact at a lower speed. The short approach produced an ordinary wound. A front shield intercepted a strike at the same tick and approach speed as the standard lane, leaving the target unwounded at contact. The barrier kept the horse stationary. The body region and base severity can differ across arrival ticks. The table compares the charge contribution separately.

## Movement and replay

Standard and ballast reached the common 3.2 m/s Hold threshold at ticks 90 and 93, at observed speeds of 3.238 and 3.241 m/s. Standard ran on for 2.374 m and stopped at tick 135 with 94.10% horse stamina. Ballast ran on for 2.499 m and stopped at tick 141 with 93.65%. The two variants use the normal acceleration and mounted fatigue path with load-sensitive braking in this ruleset. The rider's stamina and injuries remain separate from the horse's state.

The headless replay reconstructs exact new traces, and the 1× and 4× Worker clocks yield the same observation at identical command and terminal ticks. The archived S25 open and barricaded traces compare byte for byte with their exports at baseline `77cd84d`. The real Chromium Worker drill also verifies the measured contact and matched layout controls.

- Matched measurements in `test-results/l13g-metrics.ndjson`.
- S25 baseline and current exports in `test-results/l13g-s25-*-baseline.json` and `test-results/l13g-s25-*-current.json`.
- Focused container results in `test-results/l13g-focused.log` and `test-results/l13g-browser.log`.
- Receipt-tick comparison in `test-results/l13g-receipt-matrix.ndjson` and `test-results/l13g-receipt-matrix-fixed.ndjson`. Late-receipt regressions and repeated Chromium qualification in `test-results/l13g-race-focused.log` and `test-results/l13g-race-browser.log`.
