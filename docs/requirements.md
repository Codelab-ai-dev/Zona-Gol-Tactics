# Product requirements
## Scope
Independent desktop/tablet web application for football players and coaches. Spanish and English UI planned. Initial experience: 3D tactical scenario playback and editing.

## v0.1.0 functional requirements
- Render a configurable pitch (default 105 x 68 m), markings, goals, and six entities for a 3v2 plus goalkeeper scenario.
- Orbit, pan and zoom camera; provide top-down and oblique presets.
- Distinguish teams visually; show player numbers and ball.
- Load a versioned JSON scenario; validate input and show errors.
- Play, pause, step, reset and adjust playback speed; reproduce scripted movement and passes.
- Edit starting positions and scripted paths; import/export scenarios locally.

## Quality requirements
- Separate renderer and simulation; offline simulation after app assets are loaded.
- Target smooth 60 FPS on a reference desktop; measure rather than assume performance. Simulation uses a fixed 1/60 s step initially.
- Deterministic replay in the same supported runtime for the same initial state and input sequence.
- Unit tests for engine, validation and geometry; end-to-end smoke tests for main controls.

## Non-goals
Full FIFA-style gameplay, network multiplayer, accounts, production backend, photorealism, full rules, autonomous AI and reinforcement learning are outside v0.1.0.
