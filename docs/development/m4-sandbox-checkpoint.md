# M4 — Scenario builder checkpoint

Open the [scenario builder](http://localhost:5173/?mode=setup), choose Open Meadow, Reedwater Ford or Timber Gate, and set each force's spearmen, axemen, bowmen and leader. Each side can field one to 100 warriors. Choose daylight, a passing front, heavy rain, fog or moonlight, and enter a seed and battle duration. The battle begins paused with Reed under player control and Hill under the usual observation-bound CPU commander.

Use **Export JSON** to save the setup and **Import JSON** to load it again. The active setup stays in the current browser tab. **Restart custom battle** uses the same setup and seed with a fresh battle identity. **Edit setup** returns to the builder with the active values. Import errors identify unsupported versions, malformed data or out-of-range values before the battle starts.

The [sandbox setup schema](../../packages/contracts/schema/sandbox-v1.schema.json) defines the portable file. The same parser and scenario builder serve the browser and the headless runner. Group membership, deployment, terrain height, equipment, initial ammunition and leadership are derived deterministically. Each map retains its normal terrain and observation rules. On Timber Gate, the heavy-rain preset also starts the fuel damp.

## Worked setup

Import [Moonlit Ford](benchmarks/m4-moonlit-ford-setup.json) to play Reed's 16 warriors against 18 Hill warriors. The seed is `420301` and the time limit is 90 seconds. With no player orders, the [recording](benchmarks/m4-moonlit-ford-trace.json) reaches the time limit at tick 2700. Hill executes 17 move commands and three engagement commands as it closes into sight.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --sandbox-settings \
  < docs/development/benchmarks/m4-moonlit-ford-setup.json > moonlit-ford-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay \
  < moonlit-ford-trace.json
```

Contract tests cover 40 seeded setup and build round trips, mismatched versions, invalid forces and independent scenario builds. Engine tests initialize a 100-versus-100 battle on each of the three maps and replay a custom setup with ordinary player and CPU commands.

Container verification passed with 427 tests across 53 files. All 28 recorded replays re-exported exactly. All 34 browser cases passed locally, and both GitHub Actions jobs passed. The two builder cases cover validation, downloading and importing a file, reaching a real Worker battle, restarting at tick zero and recovering from invalid setup storage. Independent review identified an edit race during file reads and a narrow-screen overflow with long names. The revised tests verify that controls wait for the import and that a valid 64-character name fits at 390 px. [GitHub Actions run](https://github.com/liveweird/shieldwall/actions/runs/51515175805).
