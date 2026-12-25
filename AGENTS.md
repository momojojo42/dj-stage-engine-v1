# RANDOM.JO — Stage Engine Project Context & Consolidated Learnings (`AGENTS.md`)

> Read this file first when starting a new session in this workspace. It consolidates every creative rule, visual formula, Three.js / Blender technical learning, cost ledger, and roadmap milestone from the full V1 → V2 → AAA (`9.55/10`) build.

---

## 1. Creator Profile, Brand & Strategic Roadmap

- **Artist / Project:** `RANDOM.JO` — Chinese (East Asian) female founder & DJ based in Singapore (`Baile Funk × Color Bass / Future Bass` story-driven audiovisual sets).
- **Real DJ Hardware:** **Pioneer DDJ-400** 2-channel controller + **open 15" laptop running Rekordbox**.
- **Strategic Direction (Creator-First + Toneplay — NO Rushed Club Bookings):**
  1. **Done:** 48 Season 1 tracks cue-pointed with AI assistance; reusable `9.55/10` Three.js + Blender + GLSL + AI Video Stage Engine built & backed up on GitHub (`https://github.com/momojojo42/dj-stage-engine-v1`).
  2. **Wks 1–2 (Dec 24 – Jan 6):** Complete rough-cut basic mixes (`10–15 min` each) for all 10 Story Sets to lock track order, phrasing, and energy arcs.
  3. **Wks 3–4 (Jan 7 – Jan 20):** Full focus on transition polish (EQ bass swaps, Baile Funk vocal cuts, loop-roll builds, echo-outs, Baile Funk ↔ Color Bass bridges).
  4. **Wks 5–6 (Jan 21 – Feb 3):** Dedicated **Toneplay mastery** on DDJ-400 hot cues (`3–4` signature live Toneplay transitions) + record 2 clean flagship mixes.
  5. **Wks 7–10 (Feb 4 – Mar 5):** Unlock **Gate 7** (`1080p/60fps` YouTube MP4 + `9:16`/`3:4` TikTok/Reels/Xiaohongshu exporter) and run a consistent online publishing flywheel (**1 full AV Episode every 2 weeks + 2–3 Toneplay shorts/week**).
  6. **June 2027+:** Singapore live debut once online fanbase & repeatable content cadence are established.
- **External Cloud References:**
  - Google Doc (`RANDOM.JO — Season 1 Story Bible`): `1Q8qqcJMLDXar84YVKpRSpedTD34zPJ0WFr21FQeU1lU`
  - Google Sheet (`RANDOM.JO — DJ & AI Visuals Tracker`): `1Y7QtH92huxUC-AZmXr26sinfYpYxwmLbZfeQrNJg6Gw`
- **Local Docs Inside Repo:**
  - Interactive Progress & Roadmap Dossier: `docs/progress-dashboard.html` (modular `docs/dashboard/{styles.css,data.js,app.js}` + 21 verified PNGs in `docs/screenshots/`)
  - Technical & Story Docs: `docs/ARCHITECTURE.md`, `docs/GATE_PROGRESS_LOG.md`, `docs/STAGE_DIRECTOR_SPEC.md`, `docs/VIDEO_STORY_PLAYBOOK.md`

---

## 2. Non-Negotiable Brand & Visual Rules

1. **Solid `RANDOM.JO` Booth — ZERO Front DJ Legs:** Matte-black CNC powder-coated booth with recessed panel seams & illuminated `RANDOM.JO` front mark. Zero DJ leg pixels visible from front/Hero/Booth cameras; full grounded legs (unified ripstop cargos + chunky split-arch sneakers flush at `y = 0`) visible on `Rear Booth` (`6`) & Orbit.
2. **Hero DJ Identity:** **Fair Chinese / East Asian** concept-sheet Option B neo-low-poly DJ (`#F7D9C2` fair ivory skin, cool half-lidded glossy eyes with `clearcoat: 1.0`, faceted Frost-White star-hair with cyan clips, crisp off-white summer crop top, zero weapons).
3. **Zero Floating 3D Act Transition Text:** Never render big floating 3D Act title words on/over the LED wall.
4. **Original Mecha IP Consistency:** Keep our two original industrial mechas — **Mecha A** (weathered crimson-oxide & gunmetal + cyan visor + angular diamond chest vent) and **Mecha B** (silver-titanium & obsidian + amber-gold visor + angular diamond chest vent). **NEVER** generate white Anyma androids or Iron-Man circular chest reactors.
5. **Anti-AI-Slop UI Standard:** Any web dashboards, HUDs, or docs must follow bespoke editorial design (crisp typography, `tabular-nums`, restrained palette, zero emoji spam, zero neon cyan-purple SaaS gradients, zero floating pills covering screenshots).
6. **Transparent Dual-Bucket Cost Reporting:** Always separate **Google Cloud API Credits** from **Antigravity local coding compute**. Never echo API keys in chat, code, or commits.

---

## 3. Proven Visual Production Formulas

### Track A — Character-Consistent AI Story Cinema (`~$4.20` per 60s)
- **Model:** `gemini-omni-1.2-flash` (`1280×720`, `16:9`, `10s`, borderless).
- **3-Step Formula (100% 6/6 first-attempt pass rate):**
  1. Lock original 2-character IP sheet first (`$0`).
  2. Generate 6 varied-angle starting keyframes (`$0` — never front-facing every shot; alternate side, low-angle, over-the-shoulder, wide).
  3. Animate each keyframe with: `"Use this image as the starting frame. In a single unbroken continuous cinematic shot with no scene cuts: ..."`
- **Safety / Filter Lessons:** Avoid violent wording (`lockdown`, `shackles`, `chains` on wrists) and avoid red armor + circular blue chest core (triggers Iron-Man IP filter).
- **Playback (`src/stage/LedWall.ts`):** Pre-warm incoming MP4 `1.6s` early and smoothstep-crossfade over `0.95s` in a seamless loop with matching stage bounce & wet-floor bleed palettes.

### Track B — Real-Time Math / Painterly Hybrid & Offscreen 3D Mini-Worlds (`$0` API Cost)
- **Why It Works:** Infinite set length, `0 MB` video overhead, `$0` API spend, and `0ms` real-time reactivity to live **Toneplay pitch-hue (`pitchHue`, `toneEnergy`)** and **64-sample audio `waveform`** (`src/core/AudioEngine.ts`).
- **2D Painterly Hybrid (`LED: 2D Hybrid`):** Hand-painted gouache sky/landscape plate (`public/assets/plates/coaster_gouache_backdrop.png`) composited with real-time GLSL motion, track, train, and beat-reactive sun prism.
- **AAA True 3D Mini-World (`LED: 3D Coaster`, `src/worlds/Coaster3DWorld.ts`):** `896×504` offscreen `WebGLRenderTarget` (`17 DC`), 9-step volumetric raymarched clouds (never clay spheres), optical Gerstner ocean with crest SSS & cellular sea-foam, `512×512` procedural canvas PBR textures (`coasterPbrTextures.ts`), Sky-Sun `PMREM` IBL, 3 auto-switching 3D cameras, and dual 64-sample audio-wavelength ribbons.

---

## 4. Hard-Won Three.js & Blender 5.3 Engineering Learnings

- **WebGL2 Post-Processing Stability:** Always set `samples: 0` on `EffectComposer` `WebGLRenderTarget`, keep `HdrSanitizeShader` before bloom, and clamp every GLSL `pow(max(1e-4, val), exp)` so `NaN` never creates black bloom tiles.
- **WebGL2 Vertex Attribute Budget:** Instanced crowd shaders MUST remain `<= 12` attribute slots (`Too many attributes` error occurs above 16, and `matrix4` consumes 4 slots).
- **Performance Discipline (Current Baseline: `64–65 FPS · 193–204 DC · 1,300k tris`):**
  - Use `src/core/GeometryOptimizer.ts` (`mergeStaticMeshGroup`, `InstancedMesh`, `setReflectorVisibility(group, false)` so `WetDeck` planar mirror skips crowd/hero fans).
  - **2-Tier Spatial Crowd LOD (`src/entities/crowd/CrowdSystem.ts`):** `700` front-pit full GLB fans + `1,800` sculpted LOD1 amphitheater fans + `650` hand-anchored smartphones = **`9 DC` total** with 6 GPU wave formations (`W` key).
  - **Hero Front-Row Fans (`src/entities/HeroFans.ts`):** 7 expressive joyful fans rendered as ONE 35-bone rigid `THREE.SkinnedMesh` (`<= 8 DC`, `0` reflector DC) for Camera `7` (`Crowd Faces`) and Camera `8` (`Pit POV`), with crowd clearance pockets and hand-anchored midground phones (`-0.24 * heightScale` + exact `armLift` match).
  - **Vite Production Build (`vite.config.ts`):** `manualChunks` splits `three-core`, `three-addons`, and app code — keep `npm run typecheck && npm run build` at **0 errors / 0 warnings**.
- **AAA Material Polish (`9.55 / 10` Visual QC):**
  - Procedural `512×512` PBR maps (`stagePbrTextures.ts`, `characterPbrTextures.ts`) kill plastic CG sheen on booth, DDJ-400 jogs, trusses, fabrics, and skin.
  - Use `MeshPhysicalMaterial` subsurface sheen + clearcoat `1.0` eyes on Hero DJ/Crew/Fans, cap Frost-White hair & back-top albedo below bloom threshold, cap Xyloband emissive at `0.90–1.10` to prevent outfit washout, and NEVER negative-scale mirrored props without fixing winding (causes backface culling).
- **Blender 5.3 Headless Pipeline (`npm run export:blender`):**
  - Binary: `/Applications/Blender.app/Contents/MacOS/Blender --background --python blender/scripts/build_*.py`
  - Every character root grounded flush at `Y = 0.0000`, `export_yup=True`, named child pivots (`UpperBodyPivot`, `HeadPivot`, `ArmLPivot`, `ArmRPivot`), and studio preview PNG rendered into `blender/previews/`.

---

## 5. Dual-Bucket Cost Ledger (As of 24 Dec 2026)

| Bucket | Total Spent | Remaining / Notes |
| :--- | :--- | :--- |
| **Bucket 1 · Google Cloud API Credits (`$15,000` Pool, exp. Apr 30, 2027)** | **`$9.80`** | **`$14,990.20` left (`99.93%` untouched).** Gate 6 (`4×10s` = `$2.80`) + V2 Two-Mecha (`100s` = `$7.00`). GLSL/3D worlds & Blender = `$0.00`. Full 10-min AI episode ≈ `$17–$25`. |
| **Bucket 2 · Antigravity Local Coding Compute** | `~$65–$75 est.` | One-time reusable engine build across Gates 0–6, V2 refactor, 3D Coaster, AAA PBR, Hero Fans & Editorial Dossier. |

---

## 6. Verification & Multi-Agent Studio Workflow

- Always run `npm run typecheck && npm run build` before declaring any code edit done.
- For visual changes, capture live headless-browser renders across affected cameras (`1–8`, `?clean=1` for HUD-free inspection) and score strictly against a `>= 9.0 / 10` rubric before shipping.
- To run locally: `npm install && npm run dev` (dev server runs on `http://localhost:5173/` or `--port 5188`).

---

## 7. Reusable Workspace Skills

- **`code-refactor-perf` (`skills/code-refactor-perf/SKILL.md`)**: Whenever the user says **"code refactor"** (or asks to clean up, modularize, or speed up the codebase), read `skills/code-refactor-perf/SKILL.md` first and execute its full 4-phase workflow (Baseline Audit → Modular Folder Refactor → Lazy-Loading & GPU/Hot-Loop Speed Upgrades → 3-Agent QA Review iterating until all 3 scores reach `>= 9.0 / 10` with 0 build/lint errors).
