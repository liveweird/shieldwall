# Shieldwall

A historical real-time tactics sandbox under development. The first implementation milestone is a browser-rendering and headless simulation feasibility prototype.

## Run locally with containers

Prerequisite: an already-installed Docker-compatible container runtime with Compose. The project's packages, compiler, test runner and dev server execute inside containers.

```sh
docker compose up --build dev
```

Open [http://localhost:5173](http://localhost:5173) in your existing browser. The prototype offers 24, 80 and 200 animated figures, camera presets, manual zoom/orbit/pan, animation pause and playback speed, and frame measurements. Use **Save measurement** to export a sample. The rendering demonstration is separate from the headless physics fixture.

Run type checking, headless tests and production build:

```sh
docker compose run --build --rm tools pnpm verify
```

Run the automated browser smoke test inside the pinned Playwright image:

```sh
docker compose run --build --rm browser pnpm test:browser
```

Run the physics benchmark:

```sh
docker compose run --build --rm tools pnpm benchmark:physics
```

Stop the local dev server with `docker compose stop dev`.

The dev service mounts source files read-only, exposing port 5173 only on loopback. Package installation happens during the image build and no project packages need to be installed on the host.

## Planning and design

- [Development plan](tasks/plan.md)
- [Feature register](tasks/features.md)
- [Implementation backlog](tasks/todo.md)
- [CPU opponent design](docs/design/ai.md)
- [M0 feasibility evidence](docs/development/m0-feasibility.md)
