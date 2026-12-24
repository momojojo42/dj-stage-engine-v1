# RANDOM.JO — Stage Engine 7-Gate Progress & QC Log

**Project:** `RANDOM.JO` Reusable Three.js + Blender + AI Festival Stage Engine  
**Pilot Episodes:** `EP.07 — Heartbeat Protocol` (Foundation) & `EP.08 — Cloud Cat Cafe` (Blender 3D Plush Proof)  
**Studio Crew:** `stage-director`, `threejs-builder`, `visual-qc-critic` (strict >= 9.0/10), `qa-release-verifier`

## North-Star Target Assets
- **Target A (`EP.07` Live Camera):** `/Users/momo/.gemini/antigravity/brain/e4b1a342-be34-451c-8156-61d3a243207f/randomjo_heartbeat_protocol_target_final_1797914669855.png`
- **Target B (`EP.08` Live Camera):** `/Users/momo/.gemini/antigravity/brain/e4b1a342-be34-451c-8156-61d3a243207f/random_jo_cloud_cat_cafe_north_star_1797914619352.png`
- **Storyboard `EP.07`:** `/Users/momo/Desktop/Antigravity/Personal v16Dec2026/moodboards/EP07_Heartbeat_Protocol.png`
- **Storyboard `EP.08`:** `/Users/momo/Desktop/Antigravity/Personal v16Dec2026/moodboards/EP08_Cloud_Cat_Cafe.png`

## Gate Tracker

| Gate | Name | Status | Visual QC Score | QA Status | Antigravity Tokens (Fresh / Cache / Out · Est.) | Google API Credits ($15K Pool) | Timestamp | Notes |
| :---: | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :--- |
| 0 | Crew Setup & North-Star Mockups | DONE | 10/10 Targets | PASS | 51K / 1.0M / 19K (~$0.59) | $0.00 | 2026-12-22 12:45 SGT | 4 subagents defined; EP.07 & EP.08 live-camera North-Star targets approved |
| 1 | Hero Stage Shell (`EP.07` Base) | PASS (v6) | 9.1 / 10 | PASS (60 FPS, 312 DC) | 895K / 14.6M / 234K (~$8.70 logged; ~$10 est.) | $0.00 | 2026-12-22 13:41 SGT | Iterative QC: v3 6.6 -> v4 8.5 -> v5 8.9 -> v6 9.1/10 PASS; Booth 9.5, LED 9.6 |
| 2 | Mega-Stage, Pyro, Diverse 10-Body Crowd, Live Crew, DDJ-400 & Sunset | PASS (2B+2C) | 9.2 / 10 | PASS (60 FPS, 0 err) | 1.48M / 26.7M / 387K (~$15.02) | $0.00 | 2026-12-22 15:16 SGT | ALL 6 criteria >= 9.0: Scale 9.4, Booth 9.3, DJ 9.0, Diverse Crowd 9.1, Live Crew 9.2, Pyro 9.3 + Sunset + DDJ-400 |
| 3–5 | Auto-Cam + Act Cards (G3), Blender 5.3 GLB Hero DJ (G4) & `EP.08` 3D Velvet Plush World (G5) | PASS (All 3) | 9.1 / 10 | PASS (60 FPS, 0 err) | 516K / 11.5M / 203K (~$6.60 across G3+G4+G5) | $0.00 | 2026-12-22 15:54 SGT | G3 9.1, G4 Blender DJ 9.2, G5 EP.08 Velvet Plush 9.0; 4 editable `.blend` + `.glb` assets |
| 6 | Real AI Story Clips on Curved LED (Acts I–IV) | PASS | 9.4 / 10 | PASS (58–60 FPS, 0 err) | 875K / 8.48M / 77K (~$5.47) | $2.80 (4x10s 720p) | 2026-12-22 16:16 SGT | 4 borderless 16:9 `gemini-omni-1.2-flash` clips crossfading live on curved 38m `VideoTexture` LED + Act-synced stage/floor bleed |
| **SUM** | **Gates 0–6 Cumulative Spend** | **6 / 7 PASS** | **9.1–9.4 / 10** | **ALL PASS** | **3.82M / 62.3M / 920K (~$36–$39 one-time)** | **$2.80 / $15,000** | — | $14,997.20 Google API credits left (99.98%); full 10-min episode (~24 clips) costs ~$17–$25 |
| V2 | Production Refactor (`192 DC`), 3x Concept Fair East Asian DJ, 3x Crew, 2,500-Fan GPU Waves & 6-Scene Seamless Two-Mecha Film | PASS | 9.4 / 10 | PASS (61–64 FPS, 192 DC, 0 err) | 3.20M / 29.0M / 718K (~$26.01) | $7.00 (cumul. $9.80 / $15K) | 2026-12-22 19:37 SGT | 7.7x DC speedup, 2-tier LOD 2,500 fans + 6 wave shapes, zero floating Act text, 6 consistent two-mecha scenes |
| AAA | AAA 3D Ghibli Coastal Roller Coaster (`17 DC` mini-world) + AAA Stage Hardware & Character PBR (`MeshPhysicalMaterial` DJ/Crew, CNC Powder-Coat Booth, Volumetric Mist, Coachella Horizon & Zero-Washout Xylobands) | PASS | 9.55 / 10 | PASS (204 DC, 1,286k tris, 0 err) | Local Coding Only | $0.00 (cumul. $9.80 / $15K) | 2026-12-23 13:17 SGT | All-time high QC: Booth 9.8, LED 9.7, Comp 9.6, Realism 9.5, Lighting/Mist 9.5, Crowd 9.2; 0 raw/plastic surfaces |
| POV | Joyful Expressive Front-Row Hero Fans (`hero_fans_kit.glb` 35-bone SkinnedMesh) + Audience Cameras (`7` Crowd Faces & `8` Pit POV) + Interactive HTML Progress & Roadmap Dashboard | VERIFIED | Live Capture | PASS (64–65 FPS, 193 DC, 1,300k tris, 0 err) | Local Coding Only | $0.00 (cumul. $9.80 / $15K) | 2026-12-23 15:15 SGT | 7 smiling expressive front-row fans + Pit POV looking up at DJ & 38m LED; visual dashboard at `docs/progress-dashboard.html`; minor midground phone-height polish queued for GitHub refactor |
| 7 | 1080p/60fps YouTube MP4 & Live SG Gig Mode | PAUSED (Per User) | — | PENDING | Low | $0.00 | — | Waiting until user records her real DJ mix |

## Detailed Gate Audit Entries

### Gate 1 — Hero Stage Shell (`EP.07 Heartbeat Protocol Base`) — **PASS (`9.1 / 10`)**
- **Timestamp:** 2026-12-22 13:41 SGT
- **Live Preview URL:** `http://127.0.0.1:5188/` (`?clean=1` for HUD-free capture)
- **Visual QC Progression (`visual-qc-critic`):**
  - `v1`: Blocked — black canvas (`HalfFloatType` + `samples: 4` MSAA FBO incomplete on ANGLE/WebGL2) → Fixed in `createPipeline.ts`.
  - `v2`: Blocked — sharp black tiles from GLSL `pow(0.0, y)` `NaN` propagating inside `UnrealBloomPass` → Sanitized all shaders + added `HdrSanitizeShader` firewall.
  - `v3` (`6.6 / 10` REJECT): Flagged cartoon floor O-ring ripples, blown-out halo, grey pin crowd, booth seam, and tight crop.
  - `v4` (`8.5 / 10` REJECT): Booth hit `9.2/10` and LED hit `9.3/10`; flagged oblique vertical smoke ovals, center crowd dip, short top truss, mirror-sharp floor.
  - `v5` (`8.9 / 10` REJECT): Fixed billboarded cryo haze, full-width truss, and wet deck breakup; flagged low crowd height & upper-right red lasers.
  - `v6` (`9.1 / 10` **PASS**): Realism `9.0`, Solid Booth & Zero DJ Legs `9.5`, Lighting & Reflections `9.2`, LED Wall `9.6`, Crowd & Scale `8.0`, Composition `9.0`.
- **Technical QA (`qa-release-verifier`):** PASS (`tsc --noEmit && vite build` 0 errors, `60 FPS`, `312 DC`, `dist/` 7.7 MB, `$0.00` API credits).
- **Non-Blocking Carryover Polish for Gate 2:** Raise foreground crowd pit slightly (~15% Hero height) + matte crowd roughness, boost hero-angle front-lip wet sheen + left-flank smoke balance, add subtle hood collar creases.
- **Verified Renders:** `gate1_v6_hero.png`, `gate1_v6_booth_closeup.png`, `gate1_v6_left_side.png`.

### Gate 2 — Monumental Mega-Stage, 3D Fireworks/Pyro, Summer Low-Poly Avatars & Web Audio Beat-Sync — **PASS (`9.1 / 10`)**
- **Timestamp:** 2026-12-22 14:17 SGT
- **Live Preview URL:** `http://127.0.0.1:5188/` (`?clean=1&pyro=1` for HUD-free fireworks capture)
- **Visual QC Progression (`visual-qc-critic`):**
  - `v1` (`7.8 / 10` REJECT): Mega-Stage `8.8` & Booth `9.3` strong, but flagged overly bright daytime-pastel boxy crowd (`5.5`) and DJ bangs covering eyes + detached robot joints (`6.8`).
  - `v2`: Night-integrated & sculpted 780-fan summer rave crowd, uncovered cool half-lidded eyes + sculpted short-sleeve crisp off-white summer crop top, 5-burst grand fireworks, stage-tinted CO2 jets, midnight sky backdrop; caught console uplight over-blooming the white top in close-up.
  - `v3` (`9.1 / 10` **PASS**): Balanced studio DJ key lighting (`0` chest blowout); Mega-Stage Scale `9.3`, Booth & Zero DJ Legs `9.6`, Summer Low-Poly DJ `8.6`, Night Rave Audience `8.8`, Pyro/Fireworks `9.1`, Viral Scroll-Stopper `9.4`.
- **Technical QA:** `tsc --noEmit && vite build` **0 errors / 0 warnings**, locked **`60 FPS`**, **`$0.00` API credits**.
- **Interactive Controls Live:** `Space` Play/Pause Baile Funk MP3 (`demo_mix.mp3` + drag-and-drop any MP3/WAV), `F` Sky Fireworks, `P` Cold-Spark Fountains, `O` Summer DJ Outfit (`Frost White` / `Obsidian`), `1–5` Camera Presets.
- **Verified Renders:** `gate2_v3_hero_pyro.png`, `gate2_v3_booth_closeup.png`, `gate2_v2_left_side.png`.

### Gate 2B — Diverse 10-Body Combinatorial Audience & Live Stage Crew/MC — **PASS (`9.2 / 10`)**
- **Timestamp:** 2026-12-22 14:50 SGT
- **What Changed:**
  - Built 820-fan combinatorial neo-low-poly crowd (`10 demographic body builds × 6 diverse skin tones × 10 hairstyles/headwear × 14 night-integrated summer outfits × 6 arm poses` across 36 organic social pit clusters; packed vertex attributes from 17 → 13 so zero WebGL shader errors).
  - Built full live stage crew (`src/stage/createStageCrew.ts`): Hype MC with wireless mic, 4 diverse synchronized dancers, roaming cinema gimbal videographer with blinking red REC light, Stage Right glowing dual-screen VJ console + VJ tech, Stage Manager, 3 VIPs, and touring sub-bass stacks + roadcases reflecting live on the wet deck.
  - Upgraded `RANDOM.JO` DJ with crisp `flatShading` Frost-White star-hair + 12% larger cool half-lidded eyes.
- **Visual QC (`visual-qc-critic`):** **PASS `9.2 / 10`** — Scale `9.4`, Solid Booth & Zero DJ Legs `9.3`, Summer DJ `9.0`, Diverse Crowd `9.1`, Live Stage Crew `9.2`, Pyro/Viral `9.3`.
- **Verified Renders:** `gate2b_v2_hero_crew.png`, `gate2b_v2_booth_closeup.png`, `gate2b_v2_left_side_crew.png`.

### Gate 2C — Full Grounded DJ Legs, Authentic Pioneer DDJ-400 + Rekordbox Laptop & Golden Sunset Mode — **VERIFIED PASS**
- **Timestamp:** 2026-12-22 15:16 SGT
- **What Changed:**
  - Added full neo-low-poly baggy cargo pants + chunky white/cyan platform sneakers standing flush on `y = 0` behind the solid `RANDOM.JO` booth (0 leg pixels visible from front/Hero/Close-Up; full grounded body visible on orbit & new `Rear Booth` key `6` camera).
  - Replaced club CDJs with authentic **Pioneer DDJ-400** 2-channel controller + **open 15" DJ laptop on a stand** displaying dual-deck glowing Rekordbox waveforms.
  - Added 1-click **Coachella Golden Sunset / Midnight Night** sky & stage lighting toggle (`T` key, HUD button, `?sky=sunset|night`), silhouetting the 38m steel gantry & 4 towers against a twilight violet-to-molten-gold sunset horizon.
- **Verified Renders:** `gate2c_sunset_hero.png`, `gate2c_ddj400_closeup.png`, `gate2c_rear_booth.png` (0 console/WebGL errors).

### Gates 3, 4 & 5 Combined — Auto-Cam Director, Real Blender `.glb` Hero DJ & `EP.08 Cloud Cat Cafe` 3D Plush World — **PASS (`9.1 / 10`)**
- **Timestamp:** 2026-12-22 15:54 SGT
- **Blender Pipeline (`npm run export:blender`):**
  - `blender/randomjo_dj_hero.blend` -> `public/models/randomjo_dj_hero.glb` (558 KB, 25.5k tris, rigged named pivots `UpperBodyPivot`, `HeadPivot`, `ArmLPivot`, `ArmRPivot`)
  - `blender/ep08_plush_kit.blend` -> `ep08_cat_chef.glb` (511 KB), `ep08_marshmallow.glb` (107 KB), `ep08_croissant.glb` (200 KB)
- **Visual QC (`visual-qc-critic`):** **PASS `9.1 / 10`** (ALL 6 criteria >= 9.0: Gate 3 `9.1`, Gate 4 Blender DJ `9.2`, Gate 5 EP.08 Velvet Plush & 3D Spillover `9.0`, Solid Booth `9.1`, Lighting/Reflections/Crowd `9.0`, Viral Scroll-Stopper `9.2`).
- **Technical QA:** `tsc --noEmit && vite build` 0 errors, locked `60 FPS`, 0 WebGL errors, `$0.00` API credits spent across Gates 1–5!
- **Verified Renders:** `g345_ep08_hero_plush.png`, `g345_ep08_left_side.png`, `g345_ep07_booth_glb.png`, `g345_ep07_rear_glb.png`, `g345_check_next_act.png`.

### Gate 6 — Real AI Story Video Clips Live on the Curved 38m 3D LED Wall (`EP.07` Acts I–IV) — **PASS (`9.4 / 10`)**
- **Timestamp:** 2026-12-22 16:16 SGT
- **Generated Clips (`stage-engine/public/videos/`, `gemini-omni-1.2-flash`, `1280x720`, `10s` each, borderless 16:9):**
  - `ep07_act1_signals.mp4` (8.7 MB — Distant Signals: midnight rain + pulsing cyan sonar rings)
  - `ep07_act2_lockdown.mp4` (9.7 MB — System Lockdown: sweeping crimson hex firewall grid + ember rain)
  - `ep07_act3_break_chains.mp4` (12.0 MB — Break The Chains: electric cyan & amber plasma overdrive)
  - `ep07_act4_golden_horizon.mp4` (8.8 MB — Golden Horizon: fingertip plasma burst parting into blazing golden sunrise)
- **Three.js Engine Upgrades:**
  - Dual-texture `THREE.VideoTexture` smoothstep crossfade (`0.85s`) on the 38m curved LED wall (`src/stage/createLedWall.ts`) with zero-black-frame fallback, single-active-stream GPU decode discipline, and `LED: Video / Plate` (`V`) toggle.
  - Real-time Act-synced 3D stage bounce lights + 62m wet mirror concert deck color bleed (`src/stage/createWetDeck.ts`) + live planar mirror reflections of the playing video.
- **Visual QC (`visual-qc-critic`):** **PASS `9.4 / 10`** (Highest score yet — LED Clarity `9.6`, Act Progression `9.4`, Wet Mirror Reflection & Floor Bleed `9.5`, Exposure/Bloom `9.1`, Brand & Cast Rules `9.7`, Viral Broadcast & Perf `9.3`).
- **Technical QA:** `tsc --noEmit && vite build` **0 errors**, **`58–60 FPS`**, **0 WebGL errors**.
- **Exact Dual-Bucket Cost:** **`$2.80`** Google Cloud API Credits (`40s × $0.0695/s`, `$14,997.20 / $15,000` remaining!) · `875K fresh / 8.48M cached / 77K output` Antigravity coding tokens (`~$5.47` compute).
- **Verified Renders:** `gate6_act1_signals_hero.png`, `gate6_act2_lockdown_hero.png`, `gate6_act3_overdrive_left.png`, `gate6_act4_golden_climax.png`, `gate6_hud_video_toggle.png`.
