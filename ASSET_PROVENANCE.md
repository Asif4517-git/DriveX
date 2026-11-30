# DriveX — Asset and Third-Party Provenance

Last audited: 30 November 2026

This file records what is distributed in the GitHub integration branch and distinguishes retained source assets from active runtime assets.

## Runtime code foundations

- **Racing Games** — https://github.com/monon98/racing-games, commit `e22de885f0f7f305655d148738e033fad345e5a1`, copyright 2026 MONON98, MIT. DriveX began as an adaptation of this project. The full notice is retained at `licenses/RACING_GAMES_MIT.txt`.
- **three.js 0.187** — MIT. Runtime WebGL2 rendering, materials, loaders, instancing and scene management.
- **cannon-es 0.20** — MIT. The single authoritative rigid-body and raycast-vehicle solver.
- **React / React DOM 19** — MIT. Application interface.
- **Vite** — MIT, with `vite-plugin-singlefile` for the current production bundle.
- **Tailwind CSS** — MIT.
- **Lucide** — ISC. Creator-card and interface icons rendered from the package at runtime.
- **clsx** and **tailwind-merge** — MIT.
- **Vitest** — MIT, development/test dependency.
- **Playwright** — Apache-2.0, development/browser-verification dependency.

## Vehicle visuals

- **Current runtime vehicles** — project-authored procedural geometry in `src/car/createCar.ts` and data in `src/car/vehicles.ts`. Bodies, glasshouses, wheels, lamps, mirrors and trim are generated from Three.js primitives and custom buffer geometry. They are stylized archetypes, not exact manufacturer models.
- **Khronos Car Concept** — `public/models/concept.glb` is retained from the existing GitHub repository with its CC BY 4.0 notice at `licenses/CAR_CONCEPT_LICENSE.md`. No current roster item sets a `glb` path, so DriveX 2.0 does not load or represent it as an active vehicle.
- **Vehicle trademarks and trade dress** — real model names remain descriptive reference labels in the development roster. There is no manufacturer endorsement. Before sale, replace these labels and any recognizably derivative body design with original fictional branding unless legal review clears their use.

## Environment and texture assets

- **Palm Tree v2 source asset** — `public/environment/palm/{palm_tree.obj,diffuse.png,normal.jpg}`, by Yughues / Nobiax, CC0 1.0. Source: https://opengameart.org/content/palm-tree-v2. Notice: `licenses/PALM_NOBIAX_README.txt`. The current world does not load these files; it renders project-authored instanced trunk and frond geometry.
- **Surface textures** — the retained Poly Haven WebP files remain under `public/environment/surfaces/`, but the current `src/track/surface.ts` generates asphalt, grass, concrete and asphalt-normal canvases at runtime instead of loading them.
- **Poly Haven surfaces** — Asphalt Track, Leafy Grass and Concrete Pavement are retained CC0 assets but inactive in the DriveX 2.0 runtime.
- **World geometry** — Kerala-inspired village, proving ground, circuit scenery, road markings and facility objects are generated procedurally by the project. The environment is fictional and is not a geographically accurate reconstruction.

## Audio, fonts and creator links

- **Audio** — generated at runtime with the Web Audio API using oscillators, synthesized periodic waves and generated noise. No sampled audio or recordings from RealShift or commercial games are included.
- **Fonts** — system UI and monospace stacks only; no external font files are bundled.
- **Creator identity** — Asif Shahrukh Khan. Portfolio: https://asif4517-git.github.io/ · Instagram: https://www.instagram.com/asif_xrk/ · Email: asifsrk4517@gmail.com.

## Commercial-use status

The listed software licenses are generally compatible with commercial distribution when their notices and terms are preserved. The present asset set avoids non-commercial media, but this does **not** make the game commercially cleared. Vehicle names, body-design similarity, trademarks, dependency notices, privacy/storage behavior and every future imported asset still require a release-specific legal review.
