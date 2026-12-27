# Chhath: Arghya — The Last Light

**A miniature 3D Chhath Puja diorama. Gather five offerings, carry the soop into the river, and give arghya to the setting Sun before the last light fades.**

[**▶ Play the game**](https://chhath-arghya-the-last-light-nehxb4.freebuff.site) · [**Source on GitHub**](https://github.com/shubhamray0/chhath-arghya-the-last-light) · [MIT License](LICENSE)

![Chhath: Arghya — giving arghya as a golden ring closes around the setting Sun](docs/screenshots/10-arghya-charging.jpg)

> Built as a solo entry for the **Round 2 Festival-Based Game Development Challenge** (27 December 2026).
> Theme: **Chhath Puja — Sandhya Arghya**, the evening offering to the setting Sun.

---

## Table of contents

1. [Overview and objectives](#1-overview-and-objectives)
2. [Festival theme and concept](#2-festival-theme-and-concept)
3. [Gameplay and mechanics](#3-gameplay-and-mechanics)
4. [Visual and technical highlights](#4-visual-and-technical-highlights)
5. [Technology stack and tools](#5-technology-stack-and-tools)
6. [Architecture and project structure](#6-architecture-and-project-structure)
7. [Installation, setup and run](#7-installation-setup-and-run)
8. [Screenshots](#8-screenshots)
9. [Performance, accessibility and testing](#9-performance-accessibility-and-testing)
10. [Credits and references](#10-credits-and-references)
11. [License](#11-license)

---

## 1. Overview and objectives

**Chhath: Arghya — The Last Light** is a complete, playable browser game set on a hand-sized riverside ghat at dusk. You play a devotee who walks the ghat, gathers five traditional offerings for the *soop* (the bamboo offering basket), and carries them down the steps into the river. There, three offerings must be given to the setting Sun before the "last light" timer runs out.

The project was built to answer one question: **can a festival ritual become a game mechanic?** Instead of collecting coins or defeating enemies, the player performs a ritual. The ritual is not a cutscene. It is a timing challenge: hold to fill the soop with water, then release at the exact moment the closing ring matches the Sun's halo.

**Objectives of the build**

- Turn Chhath Puja's **Sandhya Arghya** into an original, playable 3D experience with a clear beginning, middle and end.
- Deliver the requested look: a hand-made miniature diorama with soft box lighting, rich procedural materials, clear refractive water, drifting volumetric mist, tilt-shift depth of field, soft bloom and a teal-and-amber grade.
- Make every asset procedurally — geometry, textures, sky and sound — so the repository has no downloaded art or audio and no third-party asset licensing questions.
- Ship it as a public GitHub repository and a live, publicly playable URL.
- Keep the code small, modular, readable and documented.

**What makes it different**

- The core mechanic is **the offering itself**: a ring of water tightens around the Sun as the soop fills. The player must read the Sun, not a bar.
- The whole scene is a **single continuous miniature diorama** — the same ghat, Sun and river carry you from title, to gathering, to the river, to the finale, with no loading screens.
- The visual direction combines **tilt-shift miniature photography** with a **teal-shadow / amber-highlight dusk palette** and a custom-written post-processing chain.
- The festival is treated with care: the offerings, the soop, the diya, the ghat, the river, the conch and the setting Sun are all part of the play space.

---

## 2. Festival theme and concept

**Chhath Puja** is a festival celebrated in Bihar, Jharkhand, Uttar Pradesh, Nepal and by the Chhathvasi diaspora. It thanks the Sun for life and asks for well-being. **Sandhya Arghya** is the evening offering given to the setting Sun at a riverbank or ghat. Worshippers stand in the water and offer *arghya* — water from a *soop* — to the Sun, often with *thekua*, coconut, sugarcane, banana and lit *diyas*.

**How the game turns it into play**

| Festival element | In the game |
| --- | --- |
| The ghat at sunset | A walkable riverside plaza, shrine, stall, banyan tree, steps, banks and river with marigold garlands and a toran. |
| The five offerings for the soop | Thekua on the stall table, a coconut before the shrine, a sugarcane bundle, a banana bunch and a lit diya. Each is a glowing pickup with a label. |
| Entering the river | Once the soop is complete, a golden ring appears at the water's edge at the foot of the steps. Walking into it begins the arghya. |
| Sandhya Arghya | Three timed water offerings. Hold Space, click, or the gold button to fill the soop. Release when the closing ring meets the Sun's halo. |
| The setting Sun | The Sun is a real object in the sky shader. It sinks as the 75-second last-light timer runs down and sets in the finale. |
| The last light | A 75-second timer, a shrinking light meter and a visible lowering Sun. If the light ends first, the Sun slips below the river and you may try again. |

The game is a respectful, stylised interpretation. It is not a simulation of ritual procedure or a religious instruction.

---

## 3. Gameplay and mechanics

### The loop

1. **Gather** — Walk the ghat and collect all five offerings. Each offering is a glowing 3D model with a floating label. Walk close and press **E**, **Enter**/**Space**, or the gold action button.
2. **Enter the river** — With the soop complete, a golden ring and beacon appear at the water's edge. Walk down the steps into the ring.
3. **Give arghya** — Hold to gather water. A golden ring closes in on the Sun's halo. Release when the two rings match.
   - Three offerings are needed before the last light timer runs out.
   - After three offerings, the Sun sets, lamps drift out across the water and the conch sounds.
   - The result panel shows your score, a rating, and your best score at the ghat (saved in `localStorage`).

### Controls

| Action | Keyboard | Mouse / touch |
| --- | --- | --- |
| Move | **W A S D** or **arrow keys** | On-screen D-pad (bottom-left) |
| Pick up an offering | **E**, **Enter** or **Space** near the offering | Gold action button (**Pick up**) |
| Fill the soop / give arghya | Hold **Space**, release to offer | Hold the gold **Offer** button, or click/hold the river |
| Pause / help | **H** or **?** (timer and hold pause while open) | Help button (top-right) |
| Sound on / off | **M** | Sound button (top-right) |
| Fullscreen | — | Fullscreen button (top-right) |

### Scoring

| Release quality | Ring position | Points | Feedback |
| --- | --- | --- | --- |
| **Divya** — perfect | Charge 0.90 ± 0.075 (2.475 s – 2.925 s of hold) | **1000** | "Divya — a perfect arghya" |
| **Susandhi** — good | Charge 0.90 ± 0.17 (2.19 s – 3.0 s, or slightly early/late) | **650** | "Susandhi — a true offering" |
| **A gentle offering** | Any other valid release (at least 0.13 charge) | **300** | "A gentle offering" |

The soop fills over **3.0 seconds**. Releasing very early (below 0.13 charge) does not count as an offering; the hint asks you to hold a little longer. If the soop reaches full, the offering releases automatically.

**Ratings at the end**

| Total score | Title |
| --- | --- |
| 2,700 – 3,000 | Divya — a celestial offering |
| 1,800 – 2,699 | Shraddha — a devoted offering |
| 300 – 1,799 | Sahaj — a sincere offering |

**End states**

- **Accepted (finale):** score breakdown, rating, new-best notice, and two choices — **Offer Again** (restart from gathering) or **Replay Arghya** (back to the river with a fresh timer).
- **The light has faded (timeout):** the Sun has slipped below the river; choose **Try Arghya Again** or **Start Over**.

### Design details

- **No fail state from mistakes** — only the clock. A missed release still counts as a gentle offering, so every player can finish and improve.
- **Onboarding in three lines** — the title screen lists the three steps, the in-game hint repeats the core rule, and a toast nudges the player at each phase change.
- **Readable feedback** — the score bar, three offering pips, feedback banner, ripples, light arc, camera pulse and audio cues all respond to a release.
- **Touch-first controls** — a D-pad and a large Offer button work with touch and mouse. On tall phone screens the camera pulls back and widens so both the devotee and the Sun stay in frame.

---

## 4. Visual and technical highlights

The build brief listed specific visual targets. Each one is implemented in the source:

| Requested look | How it is built | Where |
| --- | --- | --- |
| **Procedural colour variation; every stone a slightly different shade** | Every ghat block is built as merged rounded-box geometry and tinted per stone in vertex colours from a sandstone palette, with edge-wear lightening calculated from vertex curvature. Instanced rocks, pebbles and scattered stones each pick from warm, cool and ochre palettes with random scale. | `src/world.js` (`tintGeometry`, `addRoundedBox`, scatter builders) |
| **One large softbox key light from camera-left, soft shadows** | A single shadow-casting key `DirectionalLight` at `(-18, 24, 16)` (camera-left, above) with a warm tint, VSM soft shadows (`VSMShadowMap`, radius 4.5, 14 blur samples, 2048 shadow map) and a cool hemisphere fill. Three small lamp point lights add local warm pools. | `src/world.js` (lights), `src/main.js` (renderer) |
| **Detailed bump-mapped stone and wood grain** | Canvas-generated albedo, normal, bump and roughness maps for sandstone, wood, woven bamboo, river sand and water ripples. Stone uses a multi-octave fbm height field with sparse hairline cracks and pits; wood uses warped growth rings, late-wood bands and pores. Both `normalMap` and `bumpMap` are assigned to the materials. | `src/textures.js`, `src/world.js` (materials) |
| **Thousands of scattered moss clumps, grass tufts and pebbles** | Instanced scatter: 1,700 pebbles, 900 moss clumps, 1,450 grass and reed blades, and about 80 bank, waterline and submerged rocks (84 rock placements; a few submerged spots are skipped to keep the Sun's reflection path clear). Grass and reeds sway in the vertex shader. Rocks and banks also carry lotus pads, lilies and marigold garlands. | `src/world.js` (instanced scatter) |
| **Varied roughness; wet reflective patches beside matte areas** | Stone and soil roughness maps blend dry matte flake noise with damp low-roughness pools (about 0.21 vs 0.86) from the same fbm field. A separate wet dirt material dresses the banks. The ripple normal map animates the reflective water surface. | `src/textures.js`, `src/world.js` (water/soil) |
| **Clear water with realistic refraction and submerged stones visible** | The river is a `MeshPhysicalMaterial` with `transmission: 1.0`, `ior: 1.333`, thickness 0.55, teal attenuation colour and an animated tileable procedural normal map. The riverbed below has sand maps, rolling ripples, up to 22 submerged stones and an animated caustic glow texture, visible through the surface. | `src/world.js` (riverbed, water, submerged rocks) |
| **Volumetric fog with real depth** | A depth-aware 12-step ray march in the composite shader uses the scene depth texture, anisotropic Henyey–Greenstein scattering, height falloff, three-layer fbm noise and per-pixel jitter. Fog is denser near the water and glows toward the Sun. | `src/postfx.js` (`volumetricFog`) |
| **Shallow miniature depth of field, tilt-shift feel** | A 16-tap golden-angle disc blur driven by the depth texture plus a screen-space tilt band near the top and bottom of the frame. Focus distance follows the current phase (the devotee, the water's edge, the orbit centre). | `src/postfx.js` (`cocAt`, `sampleSceneWithBokeh`) |
| **Soft bloom around lamps; teal shadows, amber highlights** | A four-level HDR bloom mip chain with a warm soft-threshold prefilter. The final grade applies ACES filmic tone mapping, split-toning (cool teal in the shadows, warm amber in the highlights), a gentle S-curve and saturation, then a vignette, film grain and edge-aware AA resolve. | `src/postfx.js` (down/bloom/composite/AA passes) |

**Additional features beyond the brief**

- **Custom HDR sky shader:** amber horizon to dusty rose to teal to indigo gradient, long stratus clouds, high wisps, a Sun disc with layered HDR halo and a star field that appears in the finale. The sky is baked to a PMREM environment for reflections.
- **The Sun is gameplay:** it sits on screen behind the ring guide and physically sinks as the timer runs down.
- **Edge wear and bevels:** `RoundedBoxGeometry` blocks with curvature-based edge lightening in the vertex colours.
- **Camera motion blur:** rotational and dolly velocity-driven blur, plus radial zoom pulses on releases and transitions. Camera cuts reset velocity.
- **Procedural animation:** floating and bobbing pickups, ripple rings, water arc particles, drifting marigold petals, fireflies, flickering diyas, a flag shader, a swaying canopy and a rotating finale orbit camera.
- **Procedural soundscape (Web Audio):** filtered-noise river and wind beds, a pentatonic ambient pluck, temple-bell partials, pickup chimes, a rising gather tone, a golden-zone cue, a pour and splash, and a conch-like call for the finale. No audio files are downloaded.
- **Adaptive resolution:** after each 80-frame window, the game steps down pixel ratio if the average frame time is above 0.041 s, keeping it playable on weaker GPUs.

---

## 5. Technology stack and tools

| Layer | Tool / library | Why |
| --- | --- | --- |
| 3D rendering | **Three.js 0.180** (`WebGLRenderer`, `MeshPhysicalMaterial`, `InstancedMesh`) | Mature WebGL 2 renderer with PBR materials, physical transmission, shadow maps, PMREM and geometry utilities. |
| Post-processing | **Custom raw-WebGL chain** in `src/postfx.js` | The requested look needed a specific combination of DoF, volumetric fog, bloom, split-tone and motion blur. Writing the passes directly kept the pipeline transparent and avoided extra dependencies. |
| Build tool | **Vite 7** | Fast dev server, ES module handling and a small production bundle. |
| Language | **JavaScript (ES modules)** | No compile step for the game logic; easy to read and extend. |
| Textures and models | **Procedural Canvas 2D + geometry builders** | Every surface, diya, pickup, tree, shrine, boat, garland and flower is generated at startup. No model or texture files are shipped. |
| Audio | **Web Audio API** | All ambience and feedback sounds are synthesised in `src/audio.js`. |
| Fonts | **Cinzel** and **Jost** (Google Fonts, SIL Open Font License) | Cinzel gives the display headings a carved, temple-like feel; Jost keeps UI text clean. System fallbacks are declared. |
| Hosting | **Freebuff Sites** (Cloudflare Worker + static assets) | Serves the built `dist/` folder through a tiny worker (`worker/index.js`) and the `env.ASSETS` binding. |
| Testing (dev-time) | **Playwright Core** driving headless Chrome | Used outside the repo to play through the full game, check the mobile viewport, and capture the screenshots in `docs/screenshots/`. |
| AI assistance | **Freebuff coding agent** | Used for pair-building code, reviewing, testing and documentation, as permitted by the challenge rules. |

No game engine, art pack, sound pack, template or paid asset was used. The only runtime library is Three.js.

---

## 6. Architecture and project structure

### How a frame flows

```
Input (keyboard / pointer / D-pad)
        │
        ▼
main.js  ── game state machine (title → gather → arghya → finale | timeout)
        │        ├─ player movement, collisions, pickup detection
        │        ├─ arghya hold/release, scoring, best score
        │        ├─ phase cameras & focus points
        │        └─ DOM HUD, prompts, panel, help
        │
        ├──▶ world.update()   water normals, diyas, petals, flags, lamps, sun sink
        ├──▶ player.update()  walk cycle, soop raise/pour
        ├──▶ pickups.update() float/bob, ripple + arc particles
        ├──▶ audio.update()   ambience, scheduled bells
        │
        ▼
PostFX.render(scene, camera, params)
  1. Scene → HDR target + depth texture
  2. Camera motion blur
  3. Four-level bloom mip chain
  4. Composite: bokeh DoF → bloom → volumetric fog → ACES → grade → vignette/grain
  5. Edge-aware AA → screen
```

### Modules

| File | Responsibility |
| --- | --- |
| `src/main.js` | Entry point. Builds the renderer, world and UI bindings; owns the game state machine, input, scoring, cameras, HUD updates, adaptive resolution and the `window.__chhath` smoke-test hook. |
| `src/world.js` | Builds the whole ghat at runtime: sky and lights, merged stone/wood/bamboo architecture, shrine, stall, trees, boat, toran, banks, riverbed, water, instanced scatter, diyas, garlands, lotus, petals, mist, fireflies; exposes colliders and animation updates. |
| `src/textures.js` | Procedural texture atelier: stone, wood, weave, sand, water normal, caustics, cloth, flag, sprites and labels, each with color/normal/bump/roughness maps where relevant. |
| `src/sky.js` | Dusk sky shader, PMREM environment, ridge silhouettes, distant temple turret, sun glow sprite and `setSink`. |
| `src/postfx.js` | Custom HDR post-processing chain and its quality defaults (`POST_QUALITY`). |
| `src/player.js` | Stylised devotee built from primitives, woven soop, five mini offerings that grow in the basket, and walk/raise/pour animation. |
| `src/entities.js` | The five labelled glowing pickups, ripple ring system and arghya arc particles. |
| `src/terrain.js` | Shared layout constants and height functions for the plaza, stairs and banks. Used by both world building and gameplay. |
| `src/audio.js` | Procedural Web Audio soundscape and one-shot cues. |
| `src/utils.js` | Small math, seeded RNG and periodic noise helpers. |
| `index.html` | Semantic DOM for the loading veil, HUD, arghya bar, Sun ring guide, controls, intro, help and result panel. |
| `src/style.css` | All UI styling, responsive layout, glass panels and motion. |
| `worker/index.js` | Cloudflare Worker entry that serves the built assets. |
| `freebuff-site.json` | Deployment manifest for Freebuff Sites. |
| `docs/screenshots/` | Screenshots used in this README. |

### Project tree

```text
chhath-arghya-the-last-light/
├── index.html
├── package.json
├── bun.lock
├── vite.config.js
├── README.md
├── LICENSE
├── .gitignore
├── freebuff-site.json
├── worker/
│   └── index.js
├── docs/
│   └── screenshots/
│       ├── 01-title.jpg
│       ├── 02-gather-start.jpg
│       ├── 03-gather-pickup.jpg
│       ├── 04-gather-complete.jpg
│       ├── 05-arghya.jpg
│       ├── 06-finale.jpg
│       ├── 07-result.jpg
│       ├── 08-arghya-again.jpg
│       ├── 09-timeout.jpg
│       ├── 10-arghya-charging.jpg
│       ├── 11-mobile-arghya.jpg
│       └── 12-mobile-title.jpg
└── src/
    ├── main.js
    ├── world.js
    ├── textures.js
    ├── sky.js
    ├── postfx.js
    ├── player.js
    ├── entities.js
    ├── terrain.js
    ├── audio.js
    ├── utils.js
    └── style.css
```

### Performance notes

- The ghat architecture (stone, wood, bamboo) is merged into a small number of draw calls with per-vertex colour variation. Scatter uses `InstancedMesh`.
- One shadow-casting light, one 2048 px VSM shadow map, three local point lights. The river uses Three.js's transmission pass at 0.85 resolution scale where supported.
- All textures are generated once at boot (mostly 512² and 256² canvases). Boot takes roughly 4–9 seconds in the browser, covered by a themed loading veil.
- The post chain uses half-float render targets, one scene pass, one motion-blur pass, four progressively smaller bloom targets, one composite pass and one AA pass.
- Adaptive resolution steps pixel ratio down (up to 1.5 → 1.0 → 0.75) only if the average frame time stays above 0.041 s.

---

## 7. Installation, setup and run

**Requirements**

- A modern browser with **WebGL 2** and hardware acceleration enabled (Chrome, Edge, Firefox, Safari).
- **Bun 1.x** (used during development) or **Node.js 20+** with npm.
- Internet access for the Google Fonts stylesheet (Cinzel and Jost). The game still runs with fallback fonts offline; no other network requests are needed.

**Run locally**

```bash
# 1. Install dependencies
bun install
# or: npm install

# 2. Start the development server
bun run dev
# or: npm run dev
# opens on http://127.0.0.1:5173

# 3. Build for production
bun run build
# or: npm run build

# 4. Preview the production build
bun run preview
# or: npm run preview
```

**Deploying (Freebuff Sites)**

The repository includes a deploy manifest (`freebuff-site.json`) and a static worker (`worker/index.js`). After `bun run build`, deploy the `dist/` output:

```jsonc
// freebuff-site.json
{
  "entrypoint": "worker/index.js",
  "compatibilityDate": "2026-12-27",
  "assetsDirectory": "dist",
  "spa": true,
  "modules": [{ "name": "worker/index.js", "type": "esm", "path": "worker/index.js" }]
}
```

The same `dist/` folder can be hosted on any static host (GitHub Pages, Netlify, Cloudflare Pages, Vercel) without changes. Vite uses base `/`, so deploy at a domain root or set `base` in `vite.config.js` for a sub-path.

**Scripts**

| Command | Effect |
| --- | --- |
| `bun run dev` | Vite dev server with hot reload on `127.0.0.1:5173`. |
| `bun run build` | Production bundle into `dist/`. |
| `bun run preview` | Serves `dist/` locally. |

---

## 8. Screenshots

All screenshots were captured from the running game in Chrome (1440×900 desktop; 390×844 mobile viewport, 2× pixel density). They live in [`docs/screenshots/`](docs/screenshots/).

### Title and gathering

| Title screen | Starting on the ghat |
| --- | --- |
| ![Title screen with title and three steps](docs/screenshots/01-title.jpg) | ![Gathering phase on the plaza](docs/screenshots/02-gather-start.jpg) |
| **Pick up the banana** | **Soop complete — the golden ring has appeared** |
| ![Near the banana offering with pickup prompt](docs/screenshots/03-gather-pickup.jpg) | ![All five offerings gathered](docs/screenshots/04-gather-complete.jpg) |

### The arghya

| Awaiting the offering | Ring closing on the Sun's halo |
| --- | --- |
| ![Arghya phase, Sun with target ring](docs/screenshots/05-arghya.jpg) | ![Closing ring meets the Sun's halo](docs/screenshots/10-arghya-charging.jpg) |
| **Finale — rings of light on the river** | **Result panel** |
| ![Accepted arghya finale with floating diyas](docs/screenshots/06-finale.jpg) | ![Result panel with score and rating](docs/screenshots/07-result.jpg) |

### Timeout and mobile

| The last light fades | Mobile — title | Mobile — arghya |
| --- | --- | --- |
| ![Timeout panel](docs/screenshots/09-timeout.jpg) | ![Mobile title screen](docs/screenshots/12-mobile-title.jpg) | ![Mobile arghya view with closing ring](docs/screenshots/11-mobile-arghya.jpg) |

Additional shots: [`08-arghya-again.jpg`](docs/screenshots/08-arghya-again.jpg) (return to the river).

---

## 9. Performance, accessibility and testing

**Responsive and touch support**

- Breakpoints at 1080 px, 760 px and 420 px shrink the HUD, the arghya bar and the intro typography.
- On coarse pointers (touch) the keyboard hints are hidden and the D-pad and Offer button are the primary controls.
- On portrait phones the arghya camera pulls back to a wider, level view so the Sun, its halo, the closing ring and the devotee all fit in frame. The mobile arghya view was checked at 390×844.

**Accessibility**

- Semantic buttons with labels and ARIA attributes; live regions for status, toast and feedback; the help and result panels use `role="dialog"` and `aria-modal`.
- No keyboard-only paths are blocked: movement, pickup, arghya, help, sound and fullscreen all have accessible controls.
- Status is never shown by colour alone — pickup chips show a tick, pips fill, and text labels name every result.
- `prefers-reduced-motion` disables the remaining UI animations.
- Colour contrast: warm cream text on deep teal glass panels; the UI remains legible over bright water.

**Testing summary**

| Check | Result |
| --- | --- |
| Production build (`vite build`) | Passes; one 650 kB JS chunk, 24 kB CSS. |
| Desktop flow in headless Chrome with GPU (ANGLE / D3D11) at 1440×900 | Title → gathered all five offerings with real keyboard movement and collisions → walked down the steps → entered arghya automatically → three timed Space holds scored (perfect / good tiers verified, including 1000, 650 and 300-point releases) → finale → result panel → Offer Again → timeout panel → Try Arghya Again. |
| Mobile viewport in headless Chrome at 390×844, 2× DPR | No overflow; title and arghya fit; on-screen D-pad moved the devotee; touch-hold on the Offer button produced a perfect 1000-point offering; the Sun and ring guide are visible. |
| Help overlay | Opens/closes from button and keyboard; timer pauses while open. |
| Deployed preview build | Loaded from the public URL in headless Chrome; title → pickup → arghya → finale (3000 points) completed with no console errors. |
| Console | One harmless ANGLE shader warning about derivatives in a loop; no runtime errors. |

**Known limits**

- WebGL 2 and hardware acceleration are required. On software rendering the game loads but runs slowly.
- The initial world build is CPU-heavy (procedural textures and geometry) and takes a few seconds; the loading veil covers it.
- Sound starts on the first click or key press because browsers block autoplay before a user gesture.
- Best score is stored per browser in `localStorage`; there is no online leaderboard (a deliberate solo, no-backend choice).

---

## 10. Credits and references

**Built by:** Shubham Ray (solo participant) for the Round 2 Festival-Based Game Development Challenge, 27 December 2026.

**Libraries and services**

- [Three.js](https://threejs.org/) 0.180 — MIT License. 3D renderer, PBR materials, transmission, VSM shadows, PMREM environment and geometry merge utilities (`RoundedBoxGeometry`, `BufferGeometryUtils`).
- [Vite](https://vite.dev/) 7 — MIT License. Development server and production bundler.
- [Google Fonts](https://fonts.google.com/) — **Cinzel** (Natanael Gama) and **Jost** (Owen Earl), SIL Open Font License 1.1, loaded through Google Fonts CDN.
- [Freebuff Sites](https://freebuff.com/) — hosting for the deployed game.

**Original work**

- All game code, shaders, post-processing passes, procedural textures, geometry, animation, UI, sound design and documentation were written for this project.
- **No external art, models, textures, music, sound effects, templates or code snippets are bundled.** Icons (sun mark, sound, fullscreen, help, arrows) and the favicon are inline SVG written for the game.
- Fonts are the only third-party visual resource and are used under their open license.

**Cultural references**

- The depiction of Chhath Puja draws on the widely documented traditions of **Sandhya Arghya** — offering water and prasad (thekua, coconut, sugarcane, banana, diya) from a soop to the setting Sun at a river ghat. The game is a stylised, affectionate interpretation made for a game jam, not a ritual guide.

**AI assistance**

- AI coding tools (Freebuff) were used for code generation, review, testing and documentation, which the challenge brief permits. All gameplay decisions, the festival concept and the final assembled build were directed, reviewed and verified by the participant.

**Tools used during development**

- Chrome (headless, GPU / ANGLE D3D11) via `playwright-core` for automated playthroughs and screenshots (not a runtime dependency of the game).
- Git for version control.

---

## 11. License

Released under the [MIT License](LICENSE).

```text
MIT License · Copyright (c) 2026 Shubham Ray
```
