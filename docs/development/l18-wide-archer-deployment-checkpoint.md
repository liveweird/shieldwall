# Wide Archer Deployment

Open **Combined Skirmish**, select **80 actors** and **Standard orders**, then choose **East flank** under **Reed archer deployment**. To play the opening, select **Reed bow 1**, choose **Shoot visible targets**, and start the clock. Seed `13120` is the matched player trial. The original **Behind the line** option restarts the same seed. The option is available in player and spectator modes.

The 80-actor preset has 72 warriors, six animals and two vehicles. East flank moves exactly the eight Reed bow positions 10 m east, from a rank center of X 8 to X 18 at Z 26. The archer spacing, facing, equipment, arrows and stock CPU rules are shared across the pair.

## Matched battles

Across seeds `13116`–`13121`, the standard deployment produced zero releases by either faction. From the wide deployment Reed released eight arrows in each seed at tick 92, with personally visible targets at release. The 48 arrows made three enemy body contacts and 20 enemy shield contacts. Authoritative projectile records gave zero friendly body or shield contacts for either faction through battle end. Three stock draws became Reed wins. Moving the rank changes its position through the battle, so these results measure the deployment as a whole.

| Seed | Opposing body contacts | Opposing shield contacts | Stock result | Wide result |
| --- | ---: | ---: | --- | --- |
| 13116 | 0 | 3 | Hill win | Hill win |
| 13117 | 1 | 4 | Draw | Reed win |
| 13118 | 0 | 4 | Draw | Reed win |
| 13119 | 1 | 4 | Reed win | Reed win |
| 13120 | 1 | 3 | Draw | Reed win |
| 13121 | 0 | 2 | Draw | Draw |
| 150580 (default) | 2 | 3 | Draw | Reed win |

The separate player comparison issued Shoot at tick 0 and Hold after the first volley at 150. In seed `13120` each deployment released eight arrows at tick 91. Two arrows from the original position hit friendly bodies. The wide position hit zero friendly bodies.

## Verification

The 26 implemented opening and terminal traces replayed byte for byte. The six old opening files matched the stock build. Projectile accounting separated friendly bodies, friendly shields, opposing contacts and other dispositions, and reconciled projectiles still in flight. Capturing the authoritative evidence left the simulated outcomes unchanged.

Seventeen focused and neighboring tests passed. The browser comparison switches the deployment, checks the observed rank position and verifies ammunition spent after an ordinary Shoot command. Full fixed-seed tables, the player run and the probe source are in `test-results/l18-bow-frontage/`.
