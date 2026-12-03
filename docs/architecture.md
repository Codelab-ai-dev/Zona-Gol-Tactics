# Architecture
Use pnpm workspace + Turborepo. Start with apps/web, packages/simulation-core and packages/shared-types; add renderer-3d and scenario-editor as boundaries become useful. Future packages: tactical-engine, player-ai, analytics. Future backend: Go/PostgreSQL; not required for first milestone.

## Workspace packages
Workspace packages export TypeScript sources under a custom `source` export condition and compiled ESM under `default`. Vite, Vitest and `tsc` resolve `source`, so development needs no prebuild; plain Node resolves `dist/`, which `pnpm smoke:node` verifies. Relative imports use `.ts` extensions and are rewritten at build time (`rewriteRelativeImportExtensions`). ESLint forbids `Math.random`, `Date.now`, `performance.now` and browser globals inside `packages/simulation-core/src`.

## Pitch rendering
`simulation-core` owns the pitch configuration: `DEFAULT_PITCH` is 105 x 68 m, and scenarios are validated against the IFAB 11-a-side ranges (length 90–120 m, width 45–90 m, length > width). Small-sided pitches need a later schema change. `apps/web/src/pitch` turns a `PitchConfig` into marking primitives (strips, arcs, spots) and goal geometry as pure functions, so the regulation dimensions are unit-tested without WebGL. Markings keep their regulation size for any configured pitch; only the perimeter follows the configuration. Camera presets (oblique at 40°, top-down) are fitted by projecting the pitch corners and goal backs with a three.js camera, which is also unit-tested for several aspect ratios.

## Data flow
Scenario JSON -> validation -> simulation state -> fixed-step update -> immutable world snapshot -> interpolated renderer. UI commands enter an ordered queue at simulation tick boundaries. Rendering never mutates simulation state.

## Simulation loop and playback
`simulation-core` exposes three layers, all pure functions over frozen data:
- **Simulation** (`createSimulation`, `step`). A validated scenario is compiled once: each player's scripted `path` (keyframes in seconds) becomes a track in integer ticks. `step(sim, snapshot)` advances exactly one fixed tick. Scripted positions are a pure function of the tick (linear interpolation between keyframes), so they never accumulate floating-point error. Players without a path keep the same object (structural sharing). The ball is static until ZGT-005.
- **Playback** (`createPlayback`, `applyCommand`, `advance`, `renderSnapshot`). Commands are `play`, `pause`, `toggle`, `step` (pause, then advance one tick), `reset` (tick 0, paused, speed kept) and `setSpeed` (0.25–4×, clamped).
  - `advance(playback, realSeconds)` runs a fixed-step accumulator. It caps a frame at 0.25 s and at 16 ticks; when the cap is hit, the leftover time is dropped rather than caught up later.
  - Playback pauses when the script ends. Playing again rewinds to tick 0.
  - The caller supplies the real elapsed time; the core never reads a clock.
- **Interpolation** (`interpolateSnapshots`). While playing, the renderer draws between the previous and the current tick, using `accumulator / timestep` as the blend factor. While paused, it draws the current tick.

In `apps/web`, `PlaybackStore` holds the playback state. UI commands go into an ordered queue that is drained at the start of the next frame, before time advances, so they always land between ticks. `SimulationView` advances the store from R3F's `useFrame` and moves the player and ball objects through refs, without React re-renders. The HUD subscribes through `useSyncExternalStore`. It re-renders only when the status, tick or speed changes.

Determinism: in the same runtime, the same scenario and the same input sequence (frame durations and commands) produce identical snapshots, and the state at tick N does not depend on frame rate or speed. Both properties are tested. ESLint restricts `simulation-core/src` to relative imports and `@zgt/shared-types`. The Node smoke test checks the package's dependencies and plays the script through twice.

Scenario schema: `players[].path` is an optional list of `{ time, x, z }` keyframes. Adding it keeps the schema backward compatible, so `schemaVersion` stays 1. Validation rejects the following:
- times that are not increasing, or that are later than 600 s
- keyframes less than one tick apart
- points more than 5 m outside the lines
- segments faster than 12 m/s

## Domain
Vector3 (meters), Player, Team, Ball, Formation, Scenario, SimulationConfig, SimulationEvent, WorldSnapshot. Stable entity IDs. Version scenario schema. Time: integer ticks internally, seconds at API boundary. X/Z pitch plane, Y vertical. Pitch centered at origin.

## Physics and AI
Start with scripted kinematics and basic ball friction; introduce Rapier behind a small adapter only if needed for collisions. Later use steering, finite state machines and utility scoring, with tactical decisions at an initial 10 Hz target. LLM coaching stays outside the simulation loop.

## Execution
Start on main thread with fixed-step accumulator and capped catch-up. Move simulation to a worker when profiling warrants it. Unit tests run without browser. Use Vitest, Playwright and GitHub Actions. Local persistence via JSON import/export; IndexedDB later.
