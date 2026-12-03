# ADR-0002 — No physics engine for ball motion in v0.1.0
Status: Proposed

Context: ZGT-005 asks for scripted passes, ball motion, friction and goal detection, and to evaluate Rapier if needed. In v0.1.0 the ball only rolls along the ground. The ball does not collide with players: reception is a distance check against the intended receiver. Posts, crossbar and nets are not solid. Deterministic replay in the same runtime is a hard requirement.

Decision: Implement ball motion directly in `simulation-core` as a small fixed-step integrator: constant rolling deceleration plus air drag proportional to v², with a stop threshold. Goal and out-of-play detection use the exact line-crossing point within the tick. Do not add Rapier.

Rationale:
- None of the problems Rapier solves (contacts, stacking, rigid-body constraints) exist yet. The whole model is about 100 lines, unit-tested in plain Node.
- The same integrator computes the lead for passes to moving players (`ticksToCover`). Aiming and simulation therefore agree exactly, which would be harder to guarantee through an engine's internal solver.
- Rapier adds a WASM module of about 1–2 MB and an asynchronous initialization. It would also bring a second source of numeric behavior to keep deterministic: its enhanced-determinism build exists, but it is a separate package and adds its own constraints. It would also put a dependency inside a core that is now limited to `@zgt/shared-types`.

Consequences:
- Not modeled: lofted passes and shots (no vertical motion), bounces, spin and curve, post or crossbar rebounds, and deflections off players.
- Revisit this decision, behind a small adapter as `docs/architecture.md` already anticipates, when any of these is needed: aerial balls with bounces, collisions with players or the goal frame, or player–player contact.
