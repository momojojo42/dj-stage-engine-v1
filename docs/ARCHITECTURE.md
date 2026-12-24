# RANDOM.JO Stage Engine — V2 Production Architecture

Real-time WebGL2 / Three.js virtual festival stage engine powering **EP.07 ("Break The Chains")** and **EP.08 ("Cloud Cat Cafe")**.

---

## 1. Folder Structure

```text
stage-engine/
├── blender/
│   ├── scripts/           # Procedural Blender Python builders (build_*.py)
│   ├── scenes/            # Master .blend source files (never ships in dist/)
│   └── previews/          # Offline studio preview renders for visual QA
├── docs/
│   ├── ARCHITECTURE.md    # V2 folder layout, budgets, pipelines & controls
│   ├── GATE_PROGRESS_LOG.md
│   └── STAGE_DIRECTOR_SPEC.md
├── public/
│   └── assets/
│       ├── audio/         # Demo mix & backing tracks (demo_mix.mp3)
│       ├── cues/          # Editable show cue timeline (cue_sheet.json)
│       ├── models/        # Runtime glTF/GLB assets exported from Blender
│       ├── plates/        # High-res static LED fallback/episode plates
│       └── videos/        # Multi-act MP4 LED loops (EP.07 Acts I–IV)
└── src/
    ├── config/            # Centralized assets manifest, stage bounds, cameras
    │   ├── assets.ts
    │   ├── cameras.ts
    │   └── constants.ts
    ├── core/              # Shared rendering & geometry optimization utilities
    │   └── GeometryOptimizer.ts
    ├── effects/           # Atmosphere, volumetric beams, pyro & shaders (V2)
    ├── entities/          # Hero DJ, stage crew, crowd systems (V2)
    │   └── crowd/
    ├── episodes/          # Episode-specific 3D worlds (EP.07 / EP.08) (V2)
    ├── stage/             # Active stage modules (being migrated into V2 dirs)
    ├── types/             # Strict shared TypeScript contracts
    │   └── stage.ts
    ├── ui/                # HUD & director overlay controllers (V2)
    └── main.ts            # Application bootstrap & QA hook (__STAGE_ENGINE__)
```

---

## 2. Centralized Asset Manifest (`src/config/assets.ts`)

All runtime asset URLs live exclusively in `ASSETS` inside `src/config/assets.ts`. No module may hardcode `./models/`, `./videos/`, `./audio/`, or `./cue_sheet.json`.

| Category | Key | Path |
| --- | --- | --- |
| Models | `ASSETS.models.heroDj` | `./assets/models/randomjo_dj_hero.glb` |
| Models | `ASSETS.models.stageCrewKit` | `./assets/models/stage_crew_kit.glb` |
| Models | `ASSETS.models.crowdHeroKit` | `./assets/models/crowd_hero_kit.glb` |
| Models | `ASSETS.models.ep08CatChef` | `./assets/models/ep08_cat_chef.glb` |
| Models | `ASSETS.models.ep08Marshmallow` | `./assets/models/ep08_marshmallow.glb` |
| Models | `ASSETS.models.ep08Croissant` | `./assets/models/ep08_croissant.glb` |
| LED Plates | `ASSETS.plates.ep07` | `./assets/plates/ep07_led_plate.png` |
| LED Plates | `ASSETS.plates.ep08` | `./assets/plates/ep08_led_plate.png` |
| LED Videos | `ASSETS.videos.ep07Acts[0..3]` | `./assets/videos/ep07_act{1..4}_*.mp4` |
| Audio | `ASSETS.audio.demoMix` | `./assets/audio/demo_mix.mp3` |
| Show Cues | `ASSETS.cues.cueSheet` | `./assets/cues/cue_sheet.json` |

---

## 3. Blender Export Workflow

All hero character and designer-toy prop kits are built procedurally via Blender Python scripts under `blender/scripts/`.

- **Export all kits:** `npm run export:blender`
  - Runs every `blender/scripts/build_*.py` headlessly in Blender.
  - Saves master `.blend` scenes into `blender/scenes/`.
  - Exports Y-up `.glb` files directly into `public/assets/models/`.
  - Renders QA studio thumbnails into `blender/previews/`.
- **Clean Blender backups:** `npm run clean:blender` (removes `blender/scenes/*.blend1`).

---

## 4. Performance Budget & Optimization Strategy

Defined in `PERF_BUDGETS` (`src/config/constants.ts`):

| Metric | Target Budget | Strategy |
| --- | --- | --- |
| Frame Rate | **60 FPS** (`targetFps: 60`) | Single WebGL2 pass + UnrealBloom; zero per-frame allocations |
| Draw Calls | **< 220 DC** (`maxDrawCalls: 220`) | `mergeStaticMeshGroup` material-bucket merging, `createInstancedBatch` GPU instancing, shared material caches |
| Crowd Density | **2,500 fans** (`crowdCount: 2500`) | GPU-instanced multi-tier crowd with shader-driven wave & phone-light choreography |
| Planar Reflections | Smart culling | `setReflectorVisibility(obj, false)` tags micro-props (`userData.skipReflection = true`) so `WetDeck` skips them in reflection passes |
| Shader Stability | Zero NaN pixels | Never `pow(0.0, y)` — always guard bases with `max(1e-4, x)` |

---

## 5. Build, Typecheck & QA Commands

```bash
npm run dev           # Live Vite dev server
npm run typecheck     # Strict TypeScript check (tsc --noEmit)
npm run build         # Typecheck + production Vite bundle (dist/)
npm run export:blender
npm run clean:blender
```

Runtime QA hook exposed on `window.__STAGE_ENGINE__` (`StageEnginePublicApi` in `src/types/stage.ts`).

---

## 6. Keyboard Controls

| Key | Action |
| --- | --- |
| `Space` | Play / Pause audio mix |
| `E` | Switch episode (`EP.07 Mech` ↔ `EP.08 Cloud Cat Cafe`) |
| `A` | Toggle Auto-Cam Broadcast Director |
| `C` | Trigger next Show Act (`ACT I` → `ACT IV`) |
| `V` | Toggle LED Wall Video Mode / Static Plate |
| `T` | Toggle Sky Mode (`Sunset` ↔ `Night`) |
| `O` | Toggle Hero DJ Outfit (`Frost White` ↔ `Obsidian`) |
| `F` | Trigger Fireworks volley + shockwave |
| `P` | Trigger Cold Spark fountains |
| `1` – `6` | Jump to camera presets (`Hero`, `Booth Close-Up`, `Left Side`, `Right Side`, `High Wide`, `Rear Booth`) |
| `R` | Reset camera to `Hero` preset |
| `H` | Toggle HUD visibility |
