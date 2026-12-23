# M1 — command engine checkpoint

Date: 2026-12-23. S05–S07 implemented. S08–S10 and the M1 command sandbox gate remain open.

## Working increment

The [command preview](http://localhost:5173/?mode=command) runs an independent browser Worker owning a 12v12 training session. The Reed side has an eight-member line and four-member reserve. The Hill side has a 12-member line. The controls select a friendly group, enter a move destination or hold position, and control the actual authoritative battle clock at pause, 1×, 2× and 4×. The interface displays ticks, simulated time, clock status, enemy contact count and command lifecycle.

The [battle protocol](../architecture/battle-protocol.md) specifies the coordinate system, schema versions, capability and identity conventions, reference checks, command idempotency, order scheduling, observations and fixed-tick time semantics. JSON Schema 2020-12 is the source of truth. Generated TypeScript types and strict Ajv validation are covered by the project quality gate. Worker and headless adapters share the session. The game rules and scheduler have no rendering dependencies.

The older rendering and Rapier experiments remain accessible through the original 3D prototype. The next increment connects authoritative observations to scene rendering and camera-based selection. Navigation and physical movement follow in S09. The training scenario uses an explicit all-visible policy pending the perception system, and the hidden policy is covered by boundary tests.

## Reproducible headless example

[Recorded 60-tick trace](benchmarks/m1-command-trace.json). It exercises a 24-character session with a move intent at tick 0 and a hold intent at tick 15. The respective execution ticks are 1 and 16. The replay CLI reconstructs the session by resubmitting each command at its recorded tick and validates the final lifecycle outcomes. The exported trace reproduces byte-for-byte in the same build. Randomized gameplay rules are pending, with scenario seed 12012 preserved in the fixture.

The current tests compare identical tick-stamped commands at 1×, 2× and 4× against explicit headless advancement. The resulting observations and trace are identical at tick 30. Property tests also partition elapsed wall time into generated pulse intervals and verify tick counts across the supported rates.

## Engineering baseline

- Exact dependency versions and frozen pnpm lockfile with pinned development, Playwright and non-root static runtime images.
- Containerized Prettier, ESLint, dependency deduplication check, generated type drift, asset validation, strict TypeScript, Vitest and Vite production build.
- Browser-neutral import rules for the contracts and core simulation. Node-only diagnostics and replay use their own entry points.
- GitHub Actions verification and browser jobs for pushes and pull requests targeting `master`, with read-only repository permissions, pinned official action revisions, retained browser failure artifacts and static production HTTP smoke assertions. The equivalent local jobs and production smoke have been exercised. The [first hosted run](https://github.com/liveweird/shieldwall/actions/runs/51429555452) on commit `3331aac` completed successfully, and GitHub reports `master` as the default branch.
- The command preview and original 3D prototype load as separate entry chunks. The production build still reports the large Babylon rendering chunk. The command UI and Worker are substantially smaller and load independently.

## Verification

- Containerized `pnpm verify` passed formatting, lint, dependency checks, contract generation drift, Khronos GLB validation, type checking, 36 headless tests and production build.
- Containerized Playwright passed the full four-test suite, including the actual Worker command flow, original WebGL 2 camera controls, imported character LOD and complete six-phase renderer benchmark. After review, both command browser tests passed in a focused run, including the new visibility-change case. Five distinct browser cases passed across these runs.
- The visibility test dispatches the DOM event with a controlled `document.hidden` value in Chromium, preserving actual worker messaging and checking stable paused ticks and resume. OS-level browser backgrounding remains a manual playtest case.
- The pinned non-root production Nginx image served the command page, compiled worker bundle and rigged GLB over HTTP. CI now runs the same smoke assertions.
- Versioned headless input and replay traces validated and reproduced through the CLI.

M1 remains a command engine increment. Actual combat, physically driven character locomotion, group lifecycle and tactical scene integration are the following work packages.
