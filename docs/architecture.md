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
- **Simulation** (`createSimulation`, `step`). A validated scenario is compiled once: each player's scripted `path` (keyframes in seconds) becomes a track in integer ticks. `step(sim, snapshot)` advances exactly one fixed tick. Scripted positions are a pure function of the tick (linear interpolation between keyframes), so they never accumulate floating-point error. Players without a path keep the same object (structural sharing). Ball motion is described in the next section.
- **Playback** (`createPlayback`, `applyCommand`, `advance`, `renderSnapshot`). Commands are `play`, `pause`, `toggle`, `step` (pause, then advance one tick), `reset` (tick 0, paused, speed kept) and `setSpeed` (0.25–4×, clamped).
  - `advance(playback, realSeconds)` runs a fixed-step accumulator. It caps a frame at 0.25 s and at 16 ticks; when the cap is hit, the leftover time is dropped rather than caught up later.
  - Playback pauses once the script has ended and the ball has settled (stopped, dead, or held by a player who no longer moves). Playing again rewinds to tick 0.
  - The caller supplies the real elapsed time; the core never reads a clock.
- **Interpolation** (`interpolateSnapshots`). While playing, the renderer draws between the previous and the current tick, using `accumulator / timestep` as the blend factor. While paused, it draws the current tick.

In `apps/web`, `PlaybackStore` holds the playback state. UI commands go into an ordered queue that is drained at the start of the next frame, before time advances, so they always land between ticks. `SimulationView` advances the store from R3F's `useFrame` and moves the player and ball objects through refs, without React re-renders. The HUD subscribes through `useSyncExternalStore`. It re-renders only when the status, tick or speed changes.

Determinism: in the same runtime, the same scenario and the same input sequence (frame durations and commands) produce identical snapshots, and the state at tick N does not depend on frame rate or speed. Both properties are tested. ESLint restricts `simulation-core/src` to relative imports and `@zgt/shared-types`. The Node smoke test checks the package's dependencies and plays the script through twice.

Scenario schema: `players[].path`, `ball.owner` and `passes` are optional, so the schema stays at `schemaVersion` 1. `players[].path` is a list of `{ time, x, z }` keyframes. For paths, validation rejects the following (pass and ball rules are in the next section):
- times that are not increasing, or that are later than 600 s
- keyframes less than one tick apart
- points more than 5 m outside the lines
- segments faster than 12 m/s

## Ball, passes and goals
The ball rolls on the ground; there are no aerial balls in v0.1.0. The engine choice, including why Rapier is not used, is recorded in [ADR-0002](adr/0002-no-physics-engine-v0.1.md).

Each tick runs these steps, in this order:
1. Players move along their scripts.
2. The scripted pass for this tick, if any, is kicked.
3. The ball moves.
4. Goal and out-of-play are checked.
5. Reception is checked.

- **Friction.** Deceleration is `1 m/s² + 0.0133·v²`, integrated per tick, and the ball stops completely below 0.05 m/s. A ball kicked at 10 m/s rolls about 30 m.
- **Passes.** `passes[]` entries are `{ time, speed, to | target }`, with speeds from 3 to 35 m/s. The ball leaves from wherever it is.
  - A pass `to` a player is led: the engine aims where the receiver will be when the ball arrives, using that player's script and the same integrator as the simulation.
  - Only the intended receiver can control the ball. It does so when the ball's path in a tick passes within 1 m. If the ball has already stopped, the receiver picks it up on arrival.
  - A pass to the current owner is ignored.
- **Possession.** `ball.owner` carries the ball 0.7 m ahead in the direction of the run. When the run changes direction, the offset eases over a few ticks.
- **Goals and out of play.** These are detected when the whole ball crosses a line, using the exact crossing point within the tick.
  - A goal needs the ball to cross entirely between the posts.
  - The home team attacks +X and the away team attacks −X.
  - After a goal or an out, the ball is dead where it crossed, and later passes are ignored.
- **State.** The snapshot carries `score` and `events`, a cumulative list of `pass`, `reception`, `goal` and `out` events. Its reference changes only when a new event occurs. Reset restores the initial snapshot exactly.
- **Validation.** The ball must start inside the lines, its initial speed must be at most 35 m/s, and `ball.owner` must be an existing player. Passes must have increasing times at least one tick apart and no later than 600 s. Each needs exactly one of `to` (an existing player) or `target` (at most 5 m outside the lines), and a speed from 3 to 35 m/s.
- **Dimensions.** `GOAL_SIZE` and `BALL_RADIUS` live in the core. The renderer imports them, so the drawn goal and the detected goal are always the same size.

## Scenario editor, import and export
- **Format.** The scenario file format and its versioning policy are documented in [scenario-format.md](scenario-format.md). Validation rejects unknown fields. On success it returns a normalized, frozen copy, so export is canonical.
- **Edit mode.** The app has two modes: play and edit. Entering edit mode resets playback.
  - The canvas draws the draft scenario's initial state directly, even while the draft is invalid. It shows all paths, with handles for the selected player.
  - Players, the ball and path keyframes can be dragged on the pitch; the orbit camera is disabled during a drag. Every field can also be edited from the side panel.
  - Edits are pure functions in `apps/web/src/editor/operations.ts`. They clamp coordinates to the pitch plus margin and round to 0.1 m and 0.1 s. Validation runs on every change.
  - Undo and redo keep up to 100 steps. A whole drag counts as one step.
  - While the draft is invalid, *Probar jugada* and *Exportar* are disabled. Errors are rewritten in scene terms, for example "Local 9 · punto 1: …", and attached to their fields (`aria-invalid`, `aria-describedby`).
- **Layout.** The 3D canvas shrinks to leave room for the panel: on the right on desktop, at the bottom below 900 px. The camera preset is refit once the canvas has its new size.
- **E2E.** Playwright drives a production build (`vite preview`) in Chromium with SwiftShader WebGL. The suite covers playing the 3v2 move to the goal, keyboard playback, export→import round trip, four kinds of malformed file, dragging on the canvas, and path editing with error recovery. Canvas drags are aimed by projecting pitch coordinates with the same camera-fit function the app uses. CI runs the suite in a separate job and uploads traces on failure.

## Domain
Vector3 (meters), Player, Team, Ball, Formation, Scenario, SimulationConfig, SimulationEvent, WorldSnapshot. Stable entity IDs. Version scenario schema. Time: integer ticks internally, seconds at API boundary. X/Z pitch plane, Y vertical. Pitch centered at origin.

## Physics and AI
Start with scripted kinematics and basic ball friction; introduce Rapier behind a small adapter only if needed for collisions. Later use steering, finite state machines and utility scoring, with tactical decisions at an initial 10 Hz target. LLM coaching stays outside the simulation loop.

## Execution
Start on main thread with fixed-step accumulator and capped catch-up. Move simulation to a worker when profiling warrants it. Unit tests run without browser. Use Vitest, Playwright and GitHub Actions. Local persistence via JSON import/export; IndexedDB later.
