# Scenario file format (schema version 1)

Scenarios are plain JSON files that the app imports and exports. Two kinds of code read and write them:
- `parseScenarioJson` and `validateScenario` read them and never throw: every problem comes back in a list.
- `serializeScenario` writes the canonical form: fields in a fixed order, empty optional lists omitted, 2-space indent, and a trailing newline. A file exported, imported and exported again is byte-for-byte identical.

Units: meters and seconds. The pitch is centered at the origin. X runs along the length, and the home team attacks +X. Z runs along the width, and Y is up.

```jsonc
{
  "schemaVersion": 1,
  "id": "test-3v2",                 // used as the export file name
  "name": "Escena de prueba 3v2",
  "pitch": { "length": 105, "width": 68 },          // IFAB 11-a-side ranges
  "simulation": { "timestep": 0.016666666666666666, "seed": 42 },
  "players": [
    {
      "id": "home-9", "team": "home", "number": 9, "role": "outfield",
      "position": { "x": 20, "y": 0, "z": 0 },
      "path": [ { "time": 2, "x": 24, "z": -2 } ]      // optional
    },
    {
      "id": "away-4", "team": "away", "number": 4, "role": "outfield",
      "position": { "x": 32, "y": 0, "z": -5 },
      "controller": "agent"                             // optional: "script" (default) or "agent"; an agent has no path
    }
  ],
  "ball": {
    "position": { "x": 20.7, "y": 0.11, "z": 0 },
    "velocity": { "x": 0, "y": 0, "z": 0 },
    "owner": "home-9"                                 // optional
  },
  "passes": [ { "time": 2.2, "to": "home-7", "speed": 16 } ]   // optional; "target": { "x", "z" } instead of "to"
}
```

Every rule and limit (shirt numbers, speeds, margins, timing) is listed in [architecture.md](architecture.md), under *Simulation loop and playback* and *Ball, passes and goals*. Validation enforces them.

## Rejected input
Imports never partially apply. The current scenario stays as it is, and the user sees every error at once. A file is rejected if any of these is true:
- it is larger than 1 MB;
- it is not valid JSON;
- it is not a JSON object;
- any field at any level is unknown, such as a typo like `pases` or `posicion`;
- any value breaks the rules above.

## Versioning policy
- `schemaVersion` is an integer. This app reads and writes version 1.
- **Additive, optional fields** keep the version. This is how `path`, `ball.owner`, `passes` and `players[].controller` were added. Older files still load.
- **Breaking changes**, meaning a renamed, removed or reinterpreted field or a new required field, increase the version. They ship with a pure migration in `simulation-core` from each older version, and with tests that load files of every supported version.
- A file with a **newer** version than the app supports is rejected with an explicit message: "el archivo usa la versión N, más nueva que la que admite esta aplicación". The app never guesses at fields it does not know.
