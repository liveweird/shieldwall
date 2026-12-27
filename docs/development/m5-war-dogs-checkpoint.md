# S27 war dog checkpoint

Open the [war dog trial](http://127.0.0.1:5173/?mode=command&arena=war-dogs). The selected Reed group controls the handler. Use **Follow dog** to keep the dog nearby, **Hold dog** to keep it in place, **Release dog** to let it pursue opponents it sees, and **Recall dog** to interrupt combat and call it back. The handler's group can move independently. The panel displays the dog's stamina, fear and injury. **Inspect animal** centers the camera on the dog.

The trial authors one trained dog per handler. The dog retains its own movement and condition. Dog sight governs its pursuit, while human sight governs faction intelligence. A warrior can injure the dog with a weapon, and a bite must reach the opposing warrior through shared battlefield geometry before it can wound. Handler loss ends the dog's attack and preserves its identity. [Design and historical references](../design/animals.md#s27-war-dog-drill) · [Battle protocol](../architecture/battle-protocol.md#war-dogs).

## Fixed-seed results

The matched layouts use seed 91027. Release executes at tick 1 and Recall at tick 151. Both runs reach follow mode by tick 300.

| Layout | Observed bites | Opponent wounds at tick 300 |
| --- | --- | ---: |
| Open | Ticks 88, 118 and 148 | 3 |
| Sight screen | None | 0 |

Focused scenarios cover invalid pairs and commands, regrouping before execution, recall during an attack, concealed opponents, a blocked bite, dog injury and forced rest, handler rout and handler incapacitation. A separate clock comparison covers identical outcomes at equal ticks after pause, 1×, 2× and 4×. The open and screened trials and 11 baseline traces from the previous rulesets replayed byte-for-byte. The deterministic baseline was generated from commit `6c2c6ac`.

The container checks covered 652 tests across the repository run and the isolated retry of two Ridge and Fence cases that exceeded their timeout in the suite. Both passed on retry. The final production bundle built, and the focused S27 browser check passed twice. Logs are in `test-results/s27/verify-retry.log`, `test-results/s27/legacy-timeout-retry.log`, `test-results/s27/production-build.log` and `test-results/s27/browser-verified.log`.

The broader browser run passed 51 of 53 cases. The S27 check passed after its test waited for the Worker's pause acknowledgement. The existing 200-agent skinned prototype check timed out during screenshot comparison in both the broader run and an isolated retry. The runs are recorded in `test-results/s27/browser.log` and `test-results/s27/browser-legacy-retry.log`.

The WebGL audit paused the open drill during a live Worker attack at tick 80. The observed tick and animation phase stayed fixed while paused. The close and overview captures are in `test-results/s27/visual/`. The final comparison log and replay outputs are in `test-results/s27/replay-final.log` and `test-results/s27/replays/`.

## Repeat the headless trials

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --war-dogs open
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --war-dogs screened
```

Pipe either trace into the runner with `--replay` to compare both faction observations and the final dog and handler state.
