# L06 Voice Yard checkpoint

Open [Voice Yard](http://127.0.0.1:5173/?mode=command&arena=voice-yard). The commander stands at X 0, Z 5. The line waits at Z −6. While paused, send the line to X 4, Z −6, then advance at 1×. The line keeps its active order during the call. In **Heavy rain**, select the commander and move toward X 0, Z 0 before trying the line's order again. The **Screen** variant places a solid obstacle across the original speech path.

| Exercise | First call | Subsequent change |
| --- | --- | --- |
| Clear | Delivered at tick 30 | The line moves from tick 31 |
| Heavy rain | Failed at tick 30 | The line holds |
| Screen | Failed at tick 30 | The line holds |
| Rain approach | Failed at tick 30 | The commander's move installs at 41. The closer retry delivers at 290 |
| Explicit cancel | Cancelled at tick 11 | The local cancellation executes at tick 11 |
| Turn away | Failed at tick 30 | The commander's turn installs at tick 11 |

All six Voice Yard command-line exercises and four predecessor traces replayed byte for byte. The focused contract and lifecycle suite covers older order timing, ownership, a busy commander, same-recipient replacement, idempotency, privacy and interruption. See `test-results/l06-voice/replays.log` and `test-results/l06-voice/tests-contracts-and-simulation.log`.
