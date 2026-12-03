# ADR-0001 — Local-first independent simulation
Status: Proposed

Context: The product must be independent of Zona OS and support repeatable tactical exercises.
Decision: Browser-first React/Three.js app, pure TypeScript simulation core, fixed timestep and versioned JSON scenarios. No backend in v0.1.0.
Consequences: Fast iteration and offline simulation after loading; browser performance and cross-platform replay must be measured. Desktop packaging and server persistence remain optional later decisions.
