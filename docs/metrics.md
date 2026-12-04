# Tactical metrics (ZGT-009)

Every metric and overlay is a pure function of one `WorldSnapshot`, implemented in `packages/analytics`. They are read-only: they never feed back into the simulation. Each value describes the current tick, except the event counts, which accumulate from tick 0.

Units are meters and seconds. The home team attacks +X. All models below are deliberately simple and deterministic, and their assumptions are listed so that a value can be checked by hand.

## Time to reach (shared model)
`timeToReach(player, point, radius)` estimates when a player gets within `radius` meters of a point:

```
t = REACTION_TIME + max(0, |point − (position + velocity · REACTION_TIME)| − radius) / RUN_SPEED
```

- `REACTION_TIME = 0.3 s`. During it the player keeps their current velocity.
- `RUN_SPEED = 8 m/s`, the core's agent top speed (`AGENT_MAX_SPEED`).
- Limitations: there is no acceleration or turning, and the same model is used for every player, goalkeepers included. A player running away from the point is penalized by the reaction projection, which is the intended effect.

## Passing lanes
`passingLanes(snapshot, timestep)` returns one lane from the ball carrier to each teammate, in snapshot order. There are no lanes when the ball is loose or dead.

- **Assumed pass.** A ground pass from the ball's position to the teammate's *current* position, with no lead, at `clamp(8 + 0.5·d, 8, 25)` m/s, the speed the player AI uses. The ball rolls tick by tick with the core's friction (`nextSpeed`), so `ballTime` is exactly what the simulation would produce.
- **Margin.** At every ball position along the path, including the start, this is computed for each opponent:

  ```
  timeToReach(opponent, ballPosition, INTERCEPT_RADIUS) − timeBallIsThere
  ```

  `margin` is the minimum over all positions and opponents, and `interceptor` is the opponent who achieves it. With no opponents, the margin is `Infinity`.
- **Status:**

  | Status | Condition | Drawn as |
  | --- | --- | --- |
  | `blocked` | `margin ≤ 0`, or the ball stops before arriving | dark, short dashes |
  | `risky` | `0 < margin ≤ 0.4 s` | light grey, long dashes |
  | `open` | `margin > 0.4 s` | white, solid |

  The three styles differ in dash pattern as well as lightness, so they can be told apart without color. They are achromatic so they cannot be confused with the kits or the grass.
- **Limitations:** no lofted passes, no lead toward a running receiver, and opponents are assumed to react only to the ball's path.

## Control space
`controlGrid(snapshot)` divides the pitch into equal cells of about 2.5 m, 42 × 27 on a 105 × 68 m pitch. The cell size is adjusted so the cells cover the pitch exactly.

For each cell center, `tHome` and `tAway` are the best `timeToReach` of each team, with radius 0. The home team's control probability is:

```
p = 1 / (1 + exp(−(tAway − tHome) / CONTROL_SCALE)),   CONTROL_SCALE = 0.3 s
```

- With a 0.3 s advantage, `p ≈ 0.73`. A team with no players controls nothing, and if neither team has players the cell is 0.5.
- **Overlay:** each cell is drawn in the kit color of the team that controls it, with opacity `0.55 · |p − 0.5| · 2`. A cell at 50 % is transparent.
- **Limitations:** this is a simplified time-to-intercept model in the spirit of the published pitch-control models, without ball travel time or per-player uncertainty. It describes who would get there first, not who would win the ball.

## Team metrics (`teamMetrics`)
| Metric | Definition | Not applicable when |
| --- | --- | --- |
| Control del espacio | Mean of the team's control probability over all cells (cells are equal); the two teams sum to 1 | — |
| Anchura | Largest Z distance between two of the team's outfield players, m | fewer than 2 outfield players |
| Profundidad | Largest X distance between two of the team's outfield players, m | fewer than 2 outfield players |
| Altura de la línea | Distance from the team's own goal line to its deepest outfield player, m | no outfield players |
| Presión sobre el balón | Distance from the team's nearest player to the opposing carrier, m | the opponent does not own the ball |
| Líneas de pase | Carrier's lanes by status, shown as open / risky / blocked | the team does not own the ball |
| Pases completados | Passes to a teammate (`pass` with `to ≠ null`) whose next control (reception or interception) is by the same team, out of those attempted. Shots and clearances (`to = null`) are not counted | — |
| Recuperaciones | Tackles won, plus controls (receptions or interceptions) of a ball whose last pass came from the opponent | — |
| Goles | From the score | — |

The panel shows "—" when a metric is not applicable.

## Validation
The overlays are validated on synthetic fixtures with known answers (`packages/analytics/src/fixtures.ts`, copied to `apps/web/e2e/fixtures/`):
- **`analytics-control`.** One player per team, at (−25, −15) and (25, 15), point-symmetric about the center. Each player controls their own zone, every cell plus its opposite cell sums to 1, the total split is exactly 50/50, and points on the perpendicular bisector are contested. Mirroring the teams inverts the map.
- **`analytics-lanes`.** The carrier has three teammates. The lane with no opponent near it is open (margin 1.34 s). The lane with an opponent halfway along it is blocked (−0.34 s). The lane with an opponent who arrives just too late is risky (0.22 s). The expected values are far from the thresholds. Width, depth, line height and pressure match hand computation.

Two layers of tests check them:
- **Unit tests** (`packages/analytics`, `apps/web/src/analytics/overlay.test.ts`) check the values, the texture pixel for each zone, and the texture's row orientation.
- **E2E tests** import each fixture, switch on the layer and read pixels from the real WebGL canvas:
  - the home zone turns blue, the away zone amber, and the contested point stays unchanged;
  - the open lane is lighter than the grass and the blocked lane darker;
  - the panel shows the expected numbers.
