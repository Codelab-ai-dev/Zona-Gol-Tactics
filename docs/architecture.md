# Architecture
Use pnpm workspace + Turborepo. Start with apps/web, packages/simulation-core and packages/shared-types; add renderer-3d and scenario-editor as boundaries become useful. Future packages: tactical-engine, player-ai, analytics. Future backend: Go/PostgreSQL; not required for first milestone.

## Data flow
Scenario JSON -> validation -> simulation state -> fixed-step update -> immutable world snapshot -> interpolated renderer. UI commands enter an ordered queue at simulation tick boundaries. Rendering never mutates simulation state.

## Domain
Vector3 (meters), Player, Team, Ball, Formation, Scenario, SimulationConfig, SimulationEvent, WorldSnapshot. Stable entity IDs. Version scenario schema. Time: integer ticks internally, seconds at API boundary. X/Z pitch plane, Y vertical. Pitch centered at origin.

## Physics and AI
Start with scripted kinematics and basic ball friction; introduce Rapier behind a small adapter only if needed for collisions. Later use steering, finite state machines and utility scoring, with tactical decisions at an initial 10 Hz target. LLM coaching stays outside the simulation loop.

## Execution
Start on main thread with fixed-step accumulator and capped catch-up. Move simulation to a worker when profiling warrants it. Unit tests run without browser. Use Vitest, Playwright and GitHub Actions. Local persistence via JSON import/export; IndexedDB later.
