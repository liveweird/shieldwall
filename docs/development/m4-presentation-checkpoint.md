# M4 — Combat presentation checkpoint

Use the [melee duel](http://localhost:5173/?mode=command&arena=duel), select Reed's duelist and choose **Close inspection**. Issue **Engage nearby** and resume. Spears use a thrust, while swords and axes use the swing clip. Shield blocks, hits and incapacitation use separate poses. The combat log and inspected warrior retain the corresponding result and condition. **Overlook** returns to the wider field without changing the order or the battle clock.

The rig seeks by observed simulation ticks. Attack and bow timings follow the reported phase intervals. March cycles advance by horizontal distance, and braced marches use a shorter stride. The renderer blends rotations over four observed ticks. Incapacitated figures settle over 16 ticks, with the completed pose shown immediately if the battle ends on the incapacitating blow. Effects and poses freeze while the battle is paused. Collision, weapon contacts and physical outcomes remain governed by the simulation.

The tactical scene loads both gear-compatible model levels. Detail upgrades near 18 m and returns to the reduced model beyond 24 m. The selected warrior gets first priority when within the relevant threshold. The closest other warriors fill the remaining slots, up to 24 in total, with up to six replacements per render frame. Changing the selected warrior also updates the detail allocation while paused. Changes preserve the same logical figure, equipment, sampled pose and ownership. Last-seen enemies retain their existing dated markers. Hidden enemies provide no live geometry, shadows or reactions.

**Reduced effects** starts on when the browser requests reduced motion. A player can toggle it during active pause. It suppresses rain streaks and flickering lights while retaining fog, lighting, observed flame and smoke silhouettes, and the same contact data. The combat impact log remains available at both zoom levels.

## Verification

Container verification passed 438 tests. The rig tests compare actual joint rotations between both detail levels. The presentation browser tests pause a live duel, switch between overview and close inspection, and confirm the same pose and tick. They also check reduced effects against rain and moonlit fire. The focused run passed both presentation tests and all three rendering prototype tests, including the 200-warrior model switch.

The longer simulation fixtures and the 200-warrior browser case use explicit wall-clock timeouts to accommodate slower container runs. The simulation tests still assert the same arrival ticks, movement limits, visibility boundaries and replay outcomes.

## Audio

Spatial audio remains open. Sound generated original effects, but its source file host failed DNS resolution in the local transfer helper, including after a fresh result lookup. The sources could not be saved or validated for use. The browser build currently plays without audio.
