# Shieldwall repository guidance

Follow the owner's global development and delegation workflow.

## Project sources

- [Feature register](tasks/features.md) records all owner-proposed requirements and ideas by stable identifier.
- [Development plan](tasks/plan.md) describes game design, architecture, stack, roadmap and verification.
- [Implementation backlog](tasks/todo.md) tracks pending and completed tasks, acceptance criteria and dependencies.
- [Tactical AI design](docs/design/ai.md) describes the proposed CPU opponent.
- [M0 feasibility evidence](docs/development/m0-feasibility.md) records the first prototype measurements.
- [ADR 001](docs/development/adr-001-browser-stack.md) selects the browser stack provisionally for the command sandbox.

Whenever the owner adds or changes a game idea or constraint, update the register and relevant design/backlog entries in the same turn. Preserve deferred ideas and stable identifiers. Record which decisions are provisional and maintain verification evidence when implementing a feature.

## Development constraints

- The default Git branch is `master`. GitHub repository: `liveweird/shieldwall`.
- Use containers for dependencies, compilation, development servers, asset processing and automated tests. The owner's existing browser is permitted for interactive game rendering and browser-based editing. Obtain explicit approval before installing additional standalone native software.
- Build vertical slices with contract-first APIs and an authoritative simulation. Keep game time, physics, condition, ownership and observation rules consistent. Maintain targeted tests, independent review for substantive changes, and readable documentation.
- Initial target is the single-player skirmish sandbox. Follow the milestone dependencies and keep deferred features in the backlog until scheduled.

## Current verification

- `docker compose run --build --rm tools pnpm verify` runs asset validation, strict typecheck, the headless suite and build.
- `docker compose run --build --rm browser pnpm test:browser` runs the browser smoke test.
- `docker compose run --build --rm tools pnpm benchmark:physics` runs the wide headless feasibility fixture. Add `--layout column` for the preordered column fixture.
- `docker compose run --build --rm assets pnpm assets:generate` regenerates the owned GLBs in `public/assets`.
- `docker compose up --build -d dev` starts the local preview on port 5173.
