# Architecture
Use pnpm workspace + Turborepo. Start with apps/web, packages/simulation-core and packages/shared-types; add renderer-3d and scenario-editor as boundaries become useful. packages/player-ai holds player and team intelligence (ZGT-007, ZGT-008); packages/analytics holds tactical analytics (ZGT-009). Future packages: tactical-engine. Future backend: Go/PostgreSQL; not required for first milestone.

## Workspace packages
Workspace packages export TypeScript sources under a custom `source` export condition and compiled ESM under `default`. Vite, Vitest and `tsc` resolve `source`, so development needs no prebuild; plain Node resolves `dist/`, which `pnpm smoke:node` verifies. Relative imports use `.ts` extensions and are rewritten at build time (`rewriteRelativeImportExtensions`). ESLint forbids `Math.random`, `Date.now`, `performance.now` and browser globals inside `packages/simulation-core/src`, `packages/player-ai/src` and `packages/analytics/src`; the last two may import only `@zgt/shared-types` and `@zgt/simulation-core` besides their own files. Turbo's `typecheck` and `test` tasks depend on the same task in workspace dependencies, so a change in a package invalidates the cached results of the packages that use it.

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

Each tick runs these steps, in this order (scenes with agents add steps; see *Player intelligence*):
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
- **State.** The snapshot carries `score` and `events`, a cumulative list of `pass`, `reception`, `interception`, `tackle`, `goal` and `out` events. Its reference changes only when a new event occurs. Reset restores the initial snapshot exactly.
- **Validation.** The ball must start inside the lines, its initial speed must be at most 35 m/s, and `ball.owner` must be an existing player. Passes must have increasing times at least one tick apart and no later than 600 s. Each needs exactly one of `to` (an existing player) or `target` (at most 5 m outside the lines), and a speed from 3 to 35 m/s.
- **Dimensions.** `GOAL_SIZE` and `BALL_RADIUS` live in the core. The renderer imports them, so the drawn goal and the detected goal are always the same size.

## Scenario editor, import and export
- **Scenes.** The HUD offers the bundled scenes: *3v2 guionizado* (the default), *3v2 con IA* and *6v6 con IA*. Picking one replaces the draft, and the change can be undone. During playback the HUD shows each team's phase and lists each agent's current action. With more than six agents, the list starts collapsed so it does not cover the pitch.
- **Format.** The scenario file format and its versioning policy are documented in [scenario-format.md](scenario-format.md). Validation rejects unknown fields. On success it returns a normalized, frozen copy, so export is canonical.
- **Edit mode.** The app has two modes: play and edit. Entering edit mode resets playback.
  - The canvas draws the draft scenario's initial state directly, even while the draft is invalid. It shows all paths, with handles for the selected player.
  - Players, the ball and path keyframes can be dragged on the pitch; the orbit camera is disabled during a drag. Every field can also be edited from the side panel.
  - Edits are pure functions in `apps/web/src/editor/operations.ts`. They clamp coordinates to the pitch plus margin and round to 0.1 m and 0.1 s. Validation runs on every change.
  - Each player's *Lo mueve* field switches between script and AI. Switching to AI removes the path, and undo restores it.
  - Undo and redo keep up to 100 steps. A whole drag counts as one step.
  - While the draft is invalid, *Probar jugada* and *Exportar* are disabled. Errors are rewritten in scene terms, for example "Local 9 · punto 1: …", and attached to their fields (`aria-invalid`, `aria-describedby`).
- **Layout.** The 3D canvas shrinks to leave room for the panel: on the right on desktop, at the bottom below 900 px. The camera preset is refit once the canvas has its new size.
- **E2E.** Playwright drives a production build (`vite preview`) in Chromium with SwiftShader WebGL. The suite covers playing the 3v2 move to the goal, keyboard playback, export→import round trip, four kinds of malformed file, dragging on the canvas, path editing with error recovery, the AI scenes (3v2 to the goal, 6v6 phases and the first transition) switching a player between script and AI, and the analysis layers on synthetic fixtures (pixel colors read from the WebGL canvas and the metrics table). Canvas drags are aimed by projecting pitch coordinates with the same camera-fit function the app uses. CI runs the suite in a separate job and uploads traces on failure.

## Player intelligence
Players with `controller: "agent"` are moved by an `AgentController`, a pure function passed to `createSimulation(scenario, { agents })`. The core defines the contract and enforces the physics; `@zgt/player-ai` provides the controller (`playerAgent`). The web app always uses it. Without a controller, agents stand still.

**Core side** (`simulation-core/src/agents.ts`, `world.ts`). Each tick, before anything moves, every agent is asked for a decision based on the *previous* snapshot. A decision is a new `AgentState` (stored in `snapshot.agents`, so replay reproduces it) and an intent: a desired ground velocity and, optionally, a kick. Then the tick runs in this order:
1. Agent decisions are collected.
2. Players move. Agents are integrated with limits: 5 m/s² acceleration, 8 m/s top speed (6 m/s with the ball), pitch plus 5 m. Non-finite values count as 0. Scripted players get their velocity from their path.
3. The kick happens. An agent that owns the ball kicks if it asked to (target sanitized, speed clamped to 3–35 m/s). If an agent owns the ball, the scripted pass for that tick is ignored.
4. The ball moves, then goal and out of play are checked.
5. Control is checked. The intended receiver controls the ball within 1 m. Otherwise, the nearest agent whose position is within 0.6 m of the ball's path this tick controls it: a `reception` if the ball was loose or meant for them, an `interception` otherwise.
6. Tackles are checked. An opposing agent within 0.5 m of an owned ball takes it (`tackle` event).

Two cooldowns stop ping-pong:
- For 30 ticks after any touch, nobody can tackle and the kicker cannot regain the ball.
- A player who lost the ball in a tackle cannot tackle back for 90 ticks.

The ball records `lastTouch`. With agents, a play ends with a goal, an out, or after 600 s (`endTick`).

**AI side** (`packages/player-ai`). The AI has three layers, all pure functions of the context:
- **Perception** (`perception.ts`) answers these questions:
  - Who has the ball? A pass in flight counts for the receiver's team.
  - Where is each player's intercept point? It is found by integrating the ball's roll with the core's own physics.
  - How clear is a pass or shot lane? The lane starts 1.5 m from the ball, so a presser next to the passer does not close every lane.
  - How open is a point?
  - How much pressure is the player under?
- **Utility decisions** (`decide.ts`) are made every 6 ticks (10 Hz), or immediately when the current action stops making sense, for example after gaining or losing the ball. Every option gets a 0–1 utility. The current action gets a +0.05 hysteresis bonus, and ties go to the first option in a fixed order, so the choice is deterministic.
  - With the ball: shoot (up to 32 m away, best at 12 m or closer, aimed at the clearest post), pass (lane, receiver openness, progress, distance close to 15 m, receiver's shooting chance; weighed more under pressure), dribble (best of five directions toward goal), or hold.
  - Teammate has the ball: support, moving to the best of 14 candidate points around the carrier and its own slot. A point is good when the pass lane is clear, the point is open, it gains ground, it is near the player's slot, and it is at least 6 m from the carrier.
  - Opponent has the ball: each agent does the job the team plan gives it: press, screen, mark, or hold its slot (see *Team intelligence*). Any agent that will reach a pass before its receiver goes for it.
  - Loose ball: the agent who reaches it first chases it; the rest hold their slots. A player receiving a pass goes to meet it.
  - Goalkeeper: guards on the ball–goal line inside the goal area, comes out for loose balls in the box that they reach first, and passes or clears when holding the ball.
  - Kicks are issued on the decision tick. A pass is led to where the receiver will be, at `clamp(8 + 0.5·d, 8, 25)` m/s. A shot travels at 25 m/s.
- **Steering** (`steering.ts`) runs every tick. It uses *arrive* toward the action's target, which is recomputed each tick for press, screen, mark, shape, chase and guard. Pressing matches the carrier's velocity so the presser does not overshoot. Separation from teammates within 2.5 m keeps players apart.

Six agents cost about 25 µs per tick; the 12 agents of the 6v6, team plans included, about 60 µs. Tests cover:
- perception,
- every decision situation,
- steering limits,
- the 10 Hz rhythm,
- tick-by-tick determinism,
- the exact outcome of the bundled 3v2 AI scene,
- a seeded fuzz with no NaN.

## Team intelligence
`player-ai/src/team.ts` builds one **team plan** per team and snapshot. It is a pure function of the simulation and the snapshot, and is memoized in a `WeakMap`, so the cache cannot change any result. Every agent of the team reads the same plan, so assignments never conflict. The scenario format does not change: each agent's initial position is its slot in the formation.

- **Formation lines.** Outfield players are sorted by depth toward the opponent goal. A new line starts at every gap of 4 m or more:
  - one line: all midfielders;
  - two lines: defenders and forwards;
  - three or more: the first is the defence, the last the attack, and the rest are midfielders.
  
  The 6v6 scene is 1-2-2-1, and the 3v2 attackers form a single line. The editor shows each agent's line.
- **Phases.** Each team is in one of these phases:
  - `attack` or `defend`, depending on who has the ball (a pass in flight counts for the receiver's team);
  - `counter` or `counterpress` for 3 s after a turnover: a tackle, or controlling a ball last kicked by the other team. Only the latest control counts, so a pass between teammates ends the transition;
  - `loose`;
  - `dead`.
  
  The HUD shows both teams' phases.
- **Shape.** Slots are the initial positions, scaled around their centroid and moved with the ball:
  - Without the ball, the block is narrower and shorter (×0.70 deep, ×0.75 wide), sits behind the ball (4 m goal side of the midpoint between the formation and the ball) and slides 35 % of the way toward the ball's flank.
  - With the ball, it opens (×1.10 deep, ×1.15 wide) and moves 6 m forward.
  - On a counter, each line also pushes forward: defenders 3 m, midfielders 7 m, forwards 12 m.
  - Scaling around the centroid preserves the order of lines and lanes. Slots stay 2 m inside the lines.
- **Pressure and duties** (only without the ball). The plan gives every outfield agent exactly one duty:
  - **press**: the nearest agent goes to the ball. In a mid block, the team does not press in the opponent's final third unless that agent is within 8 m.
  - **screen**: only in counterpress, a second agent within 25 m stands on the passing lane to the most dangerous opponent (the one closest to our goal), 35 % of the way from the ball.
  - **mark**: zonal. An opponent inside the 18 m zone around a free agent's slot is marked by the closest slot (greedy, deterministic tie-breaks).
  - **shape**: everyone else holds their slot, sprinting back when more than 10 m away while defending.
- **Transitions on the ball.** On a counter, a pass that does not gain ground is worth half as much. A pass back to one's own goalkeeper is an exit under pressure, not a first option.

Tests cover:
- formation lines;
- shape properties: compact without the ball, behind the ball, sliding with it, line order kept in every phase, inside the pitch;
- counter pushes per line;
- phase and turnover rules, including the 3 s window and own-team passes;
- duty assignment: one presser, unique marks, mid-block trigger, counterpress with a screen;
- invariants over a 60 s 6v6 match: never two pressers, no opponent marked twice, the defending team's defenders behind its forward in at least 90 % of samples;
- determinism, cache neutrality and the pinned opening of the 6v6.

## Tactical analytics
`@zgt/analytics` (ZGT-009) computes passing lanes, a control-space grid and per-team metrics as pure functions of one `WorldSnapshot` (plus the timestep). It never feeds back into the simulation. Results are memoized per snapshot in `WeakMap`s and frozen. The ball path of a lane reuses the core's `nextSpeed` and `INTERCEPT_RADIUS`, so it matches the physics. Definitions, formulas, thresholds and limitations are in [metrics.md](metrics.md).

In the web app, the **Análisis** panel (bottom-left, play mode only) shows the metrics table for the current tick and two toggleable layers: control space, a `DataTexture` with one texel per cell in the kit colors, and the carrier's passing lanes, drawn with drei `Line` and styled by status with distinct dash patterns. The layers stay visible when the panel is collapsed. They read `PlaybackStore.currentSnapshot()`, so they follow pause, step and seek. The synthetic fixtures `analytics-control` and `analytics-lanes` (`packages/analytics/src/fixtures.ts`) have known answers. They are copied as JSON to `apps/web/e2e/fixtures/`, and a unit test keeps the two copies equal.

## Domain
Vector3 (meters), Player, Team, Ball, Formation, Scenario, SimulationConfig, SimulationEvent, WorldSnapshot. Stable entity IDs. Version scenario schema. Time: integer ticks internally, seconds at API boundary. X/Z pitch plane, Y vertical. Pitch centered at origin.

## Physics and AI
Start with scripted kinematics and basic ball friction; introduce Rapier behind a small adapter only if needed for collisions. Player AI uses steering and utility scoring at 10 Hz (see *Player intelligence*), coordinated by a per-team plan (see *Team intelligence*). LLM coaching stays outside the simulation loop.

## Execution
Start on main thread with fixed-step accumulator and capped catch-up. Move simulation to a worker when profiling warrants it. Unit tests run without browser. Use Vitest, Playwright and GitHub Actions. Local persistence via JSON import/export; IndexedDB later.
