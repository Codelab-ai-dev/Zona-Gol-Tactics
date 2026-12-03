# Asset provenance

Every visual element in the app is original and generated at runtime from code in this repository. No third-party models, textures, fonts, images or sounds are bundled or downloaded. Add a row here before adding any external asset, with its source, author, license and the date it was added.

| Asset | Where | Origin | License |
| --- | --- | --- | --- |
| Pitch, markings, goals and nets | `apps/web/src/pitch/` | Three.js primitives built from IFAB Law 1 measurements | Project code |
| Players (mannequin, ground ring) | `apps/web/src/players/PlayerMesh.tsx` | Three.js primitives (cylinders, capsule, sphere, ring) | Project code |
| Shirt-number badges | `apps/web/src/players/badge.ts` | Drawn at runtime on a 2D canvas with the system font stack | Project code; no font file shipped |
| Ball | `apps/web/src/players/BallMesh.tsx` | Three.js sphere, size-5 dimensions | Project code |
| Team kits and palette | `apps/web/src/players/appearance.ts` | Original colors; no real club's kit or crest | Project code |
| Favicon | `apps/web/public/favicon.svg` | Hand-written SVG | Project code |

## Notes
- drei's `<Text>` is deliberately not used: it fetches a default font from a CDN at runtime, which would break offline use and add an undocumented third-party asset.
- Kit colors are chosen so the four shirts (two teams, two goalkeepers) stay distinguishable from each other and from the grass under normal vision, protanopia, deuteranopia and tritanopia (CIELAB ΔE ≥ 20, verified in `appearance.test.ts`). Teams are also told apart without color: home badges are circles, away badges are diamonds.
