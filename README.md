# RANDOM.JO — Live Festival Stage Engine

Reusable **Three.js + Blender 5.3 + Real-Time GLSL + AI Video** festival stage engine built for **RANDOM.JO** audiovisual DJ sets (10–40 min YouTube story episodes, vertical Toneplay shorts, and live HDMI stage projection).

![RANDOM.JO AAA 9.55/10 Stage Left Broadcast](./docs/screenshots/08_aaa_stage_left_side.png)

## Highlights

- **Monumental 38m Curved LED Stage (9.55 / 10 Visual QC):** CNC powder-coated matte `RANDOM.JO` DJ booth, authentic Pioneer DDJ-400 + Rekordbox laptop, galvanized steel truss gantry, 4 vertical strobe towers, symmetric wedge monitors, wet mirror concert deck, volumetric stage-edge mist, sky fireworks, and cold-spark fountains.
- **High-Performance WebGL2 (`64–65 FPS · ~193 DC`):** 7.7× draw-call optimization (`GeometryOptimizer`, `InstancedMesh`, reflector culling) running **2,500 spatially LOD-batched GPU crowd fans** (6 beat-synced wave & shape formations), **650 hand-anchored swaying smartphones**, **7 expressive 35-bone SkinnedMesh front-row Hero Fans**, and **6 live stage crew members**.
- **4 Live LED Visual Modes (`V` Key):**
  1. **AI Video Cinema (`LED: Video`):** Dual `VideoTexture` seamless 60s crossfade loop (`EP.07` 6-scene Two-Mecha film) with Act-synced stage bounce & wet-floor reflections.
  2. **AAA True 3D Coastal Coaster (`LED: 3D Coaster`, `17 DC` offscreen):** Real-time `WebGLRenderTarget` mini-world with 9-step volumetric clouds, optical Gerstner ocean, procedural PBR coastal villas/pier/Ferris wheel, 3 auto-switching cameras, Toneplay pitch-hue prisms, and dual 64-sample live audio-wavelength ribbons (`$0` API cost).
  3. **Painterly Math Hybrid (`LED: 2D Hybrid`):** Hand-painted Studio Ghibli gouache backdrop composited with real-time math track, train, and beat-reactive sun prism.
  4. **Static Episode Plate (`LED: Plate`):** Instant episode visual fallback (`EP.07` / `EP.08`).
- **Reproducible Blender 5.3 Pipeline:** Every `.blend` source and headless Python builder lives in `blender/` and exports clean `.glb` models via `npm run export:blender`.
- **Interactive Progress & Roadmap Dossier:** Open [`docs/progress-dashboard.html`](./docs/progress-dashboard.html) locally (`file://`), via Vite (`/docs/progress-dashboard.html`), or on GitHub Pages for all 21 milestone renders, Before → After optical comparison slider, and interactive co-dev roadmap.

---

## Quickstart

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` (append `?clean=1` to hide the HUD for clean capture, `?sky=sunset` or `?sky=night` to force sky mode).

### Useful Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run build` | Typecheck + split production bundle (`dist/`) |
| `npm run preview` | Preview production build locally |
| `npm run export:blender` | Headlessly rebuild & export all `.glb` models via Blender 5.3 (macOS) |
| `npm run clean:blender` | Remove Blender `.blend1` backup files |

---

## Live Keyboard Controls

| Key | Action |
| :--- | :--- |
| `1` – `6` | Broadcast cameras: Hero, Booth Close-Up, Left Side, Right Side, High Wide, Rear Booth |
| `7` | **Crowd Faces** — close-up on 7 expressive smiling front-row Hero Fans |
| `8` | **Pit POV** — audience eye-level view looking up at DJ & 38m LED wall |
| `V` | Cycle LED mode: `Video` → `3D Coaster` → `2D Hybrid` → `Plate` |
| `W` | Cycle 6 GPU crowd wave shapes (`Auto`, `Stadium Wave`, `Neon Heart`, `Radial Ripple`, `Star Spiral`, `Phone Sway`, `Drop Mosh`) |
| `C` | Crossfade to next scene in the 6-scene Two-Mecha loop |
| `E` | Switch episode (`EP.07 Heartbeat Protocol` ↔ `EP.08 Cloud Cat Cafe` 3D plush world) |
| `T` | Toggle Coachella Golden Sunset ↔ Midnight Night sky |
| `A` | Toggle Auto-Cam Broadcast Director |
| `O` | Toggle Hero DJ outfit (`Frost White` ↔ `Obsidian`) |
| `F` / `P` | Trigger Sky Fireworks / Cold-Spark Fountains |
| `Space` | Play / Pause Web Audio mix (or drag-and-drop any `.mp3` / `.wav` onto **Load MP3**) |
| `H` / `R` | Toggle HUD / Reset Orbit Camera |

---

## Repository Structure

```text
stage-engine/
├── src/
│   ├── config/        # Camera presets (8 cams), episode registry, stage dimensions
│   ├── core/          # Engine, AudioEngine (64-pt wave + Toneplay), GeometryOptimizer, Pipeline, SkySystem
│   ├── stage/         # MainStage, LedWall, WetDeck, Booth, LightingRig, stagePbrTextures
│   ├── entities/      # HeroDj, StageCrew, HeroFans (35-bone SkinnedMesh) & crowd/ (2,500 LOD + choreography)
│   ├── worlds/        # Coaster3DWorld (17 DC PBR + volumetric clouds), coasterPbrTextures, Coaster2DHybrid
│   ├── effects/       # PyroSystem, AtmosphereFx (volumetric floor mist)
│   ├── episodes/      # EpisodeManager, Ep08PlushWorld
│   └── ui/            # HudController
├── blender/           # Headless Python builders (scripts/), source .blend scenes/, studio previews/
├── public/assets/     # Exported .glb models, 6×10s .mp4 clips, gouache plates, demo audio
└── docs/              # Editorial Progress & Roadmap Dossier (progress-dashboard.html + dashboard/ + screenshots/)
```

---

## Pushing to GitHub

All media assets (`public/assets/videos/*.mp4` are `6–13 MB` each, well under GitHub's `100 MB` file limit) are cleanly tracked as binary via `.gitattributes`. To push to a new GitHub repository:

```bash
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

*(Optional: If you later add longer/larger video files, install Git LFS via `brew install git-lfs && git lfs install` and uncomment the LFS rules in `.gitattributes`.)*
