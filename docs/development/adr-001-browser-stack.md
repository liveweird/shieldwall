# ADR 001 — Browser-native game and headless simulation

Status: accepted provisionally for M1, 2026-12-23.

## Context

Shieldwall targets single-player desktop skirmishes with up to 200 individual combatants, continuous tactical zoom and stylized 3D assets. The development environment is macOS, with Windows intended for play. The existing browser may use the host GPU; project dependencies, build tooling, automated tests and asset processing run in containers.

## Decision

Proceed with the browser-native stack for the first command sandbox:

- TypeScript for domain logic, simulation and interface contracts.
- Babylon.js for rendering, with WebGPU preferred and a WebGL 2 fallback.
- Rapier 3D WebAssembly for collision and spatial-query experiments, using controlled character movement.
- GLB for owned, validated skeletal character assets; shared materials and pose batching at distance, individual rigs at tactical inspection distance.
- React and Vite for the browser interface, pnpm and Node 24 for the containerized toolchain.
- Vitest for headless checks and Playwright for browser integration tests.

M1 will introduce a renderer-independent fixed-tick simulation callable from Node and a browser Worker. Versioned commands and faction observations are the boundary between the interface and game rules. Select contract generation and validation tooling in S06. Choose the production navigation approach after the S09 movement experiments.

## Evidence and limits

The [M0 measurements](m0-feasibility.md) establish imported skinned rendering and continuous camera zoom in Firefox on the M5 Max, and actual Rapier static collision and projectile sweeps in Linux arm64 containers. Shared distant animation poses materially reduce CPU submission cost at 200 characters. Both WebGPU and WebGL 2 render the imported models on the Mac. The headless column fixture demonstrates a repeatable, ordered route through the ford, and the wide fixture retains the more difficult compression and stall case.

The production combat simulation, final art, navigation, fog of war, realistic contact, memory budgets, device-loss recovery and Windows performance still require qualification. The browser stack is suitable for the next implementation milestone based on the measured prototype and the owner's container requirements. Revisit the rendering decision if representative gameplay fails the performance/readability budget after targeted optimization or Windows testing exposes a material limitation. Keep simulation contracts and source art portable.

## Consequences

The project owns the tactical UI, simulation, asset pipeline, navigation integration and content editing workflow. Web graphics code must remain separate from authoritative battle state, and render quality must never affect command, physics or perception results. CI browser tests establish functional behavior; real GPU measurements remain part of hardware qualification.
