# M4 — Combat presentation checkpoint

Use the [melee duel](http://localhost:5173/?mode=command&arena=duel), select Reed's duelist and choose **Close inspection**. Issue **Engage nearby** and resume. Spears use a thrust, while swords and axes use the swing clip. Shield blocks, hits and incapacitation use separate poses. The combat log and inspected warrior retain the corresponding result and condition. **Overlook** returns to the wider field without changing the order or the battle clock.

The rig seeks by observed simulation ticks. Attack and bow timings follow the reported phase intervals. March cycles advance by horizontal distance, and braced marches use a shorter stride. The renderer blends rotations over four observed ticks. Incapacitated figures settle over 16 ticks, with the completed pose shown immediately if the battle ends on the incapacitating blow. Effects and poses freeze while the battle is paused. Collision, weapon contacts and physical outcomes remain governed by the simulation.

The tactical scene loads both gear-compatible model levels. Detail upgrades near 18 m and returns to the reduced model beyond 24 m. The selected warrior gets first priority when within the relevant threshold. The closest other warriors fill the remaining slots, up to 24 in total, with up to six replacements per render frame. Changing the selected warrior also updates the detail allocation while paused. Changes preserve the same logical figure, equipment, sampled pose and ownership. Last-seen enemies retain their existing dated markers. Hidden enemies provide no live geometry, shadows or reactions.

**Reduced effects** starts on when the browser requests reduced motion. A player can toggle it during active pause. It suppresses rain streaks and flickering lights while retaining fog, lighting, observed flame and smoke silhouettes, and the same contact data. The combat impact log remains available at both zoom levels.

## Verification

Container verification passed 438 tests. The rig tests compare actual joint rotations between both detail levels. The presentation browser tests pause a live duel, switch between overview and close inspection, and confirm the same pose and tick. They also check reduced effects against rain and moonlit fire. The focused run passed both presentation tests and all three rendering prototype tests, including the 200-warrior model switch.

The longer simulation fixtures and the 200-warrior browser case use explicit wall-clock timeouts to accommodate slower container runs. The simulation tests still assert the same arrival ticks, movement limits, visibility boundaries and replay outcomes.

## Audio

Choose **Sound** in the battlefield controls to enable short spatial effects. Sound starts off, and the volume control starts at 30%. Shield blocks, weapon contacts and arrow releases use original procedural effects generated in the browser. Distance and camera orientation govern level and stereo placement. The mix keeps the pitch and duration of each effect at 1×, 2× and 4×.

Effects consume only the faction's published combat events and their observed positions. Pausing, muting, hiding the page and restarting prevent queued history from playing on resume. A fresh observed impact can finish its short tail when the battle ends. Four scheduling attempts per 100 ms and twelve active voices bound the workload at full strength. The effect clips, attenuation and initial volume are provisional.

An earlier Sound export could not be transferred because its file host failed DNS resolution. The game synthesizes these effects locally. [Directional perception and tactical intelligence](../design/perception.md).

The production preview captured actual stereo output in native Mac Chrome in the duel, shieldwall, archery and mixed skirmish at overview and close zoom and at 1×, 2× and 4×. The excerpts at 100% volume had nonzero audio on both channels and peaks below full scale. The automated browser test uses the real Worker and Web Audio nodes to check opt-in, playback, pause, mute, restart and narrow-window controls. Integration passed 458 headless tests and seven focused browser checks. [Mac playback evidence](benchmarks/m4-foley-capture.json).

### Combat audio review revision

The first listening pass found a tambourine-like sound in both clips. The mixed 4× excerpt lasted 1.1 seconds and peaked about 7 dB below the duel. The revised shield sound layers a wood crack and leather slap. Impacts use a dense, low-mid transient and bow releases use a brief string sweep and snap. Each cue has four deterministic variants and a short decay.

The camera distance for half gain increased from 38 m to 64 m. The gain still falls with distance and the near-field maximum is 0.11. Combat cues come from the faction observation. When a burst exceeds the start budget, the player gives closer cues precedence within each sound priority.

New nine-second captures use the stereo output of the production Web Audio graph in Mac Chrome at 100% in-game volume. The close duel peaked at 0.066 and the mixed 4× overview at 0.078, up from 0.030 in the first mixed clip. The overview recorded 131 cue starts and audible combat through the end of the excerpt. The close archery sample provides a separate bow reference. The WAVs and capture report are in `test-results/qualification/foley-mix-revision/`.

Container verification passed 581 headless tests and the production build. The focused browser foley test passed on the revised player. Independent review confirmed the burst regression covers the case where earlier distant contacts fill the available starts before a closer cue arrives.

The owner accepted the revised mix for the first sandbox release on 2026-12-27. Further refinement is tracked under [L12](../../tasks/todo.md#later-milestones).
