# Zona-Gol-Tactics
Independent football tactical simulation and training application by BrambiLab.

## Goal
Build a browser-first 3D tactical studio with reproducible simulations, a scenario editor, and eventually autonomous player agents and tactical analytics. No dependency on Zona OS or Zona-Gol.

## First milestone: v0.1.0 — Simulation Foundation
A local, reproducible 3v2 scenario with pitch, players, ball, camera, scripted movements, pause, reset and playback. Full matches and autonomous tactics follow later.

See [requirements](docs/requirements.md), [architecture](docs/architecture.md), [roadmap](docs/roadmap.md), [asset provenance](docs/assets.md), [scenario format](docs/scenario-format.md), and [agent guidelines](CLAUDE.md). Development tasks are tracked in GitHub Issues.

## Development
Requirements: Node 22+ (see `.nvmrc`) and pnpm via Corepack (`corepack enable`). The pnpm version is pinned in `packageManager`.

```sh
pnpm install
pnpm dev          # test scene at http://localhost:5173 (1/2: oblique/top-down view · Space: play/pause · →: step · R: reset · E: edit)
pnpm check        # lint, typecheck, tests, build and the Node smoke test
pnpm e2e          # Playwright end-to-end tests against a production build (first run: pnpm --filter @zgt/web exec playwright install chromium)
```

| Path | Contents |
| --- | --- |
| `apps/web` | React + Vite + React Three Fiber app |
| `packages/simulation-core` | Pure TypeScript simulation core; no UI, browser or rendering dependencies |
| `packages/shared-types` | Domain types shared by core and apps |

Individual tasks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm smoke:node` (runs the built core in plain Node).
