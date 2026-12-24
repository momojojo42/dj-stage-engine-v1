/* RANDOM.JO Stage Engine — Editorial Dossier Data Module
 * Loaded via classic <script defer> so it works identically on file://, Vite dev server, and GitHub Pages.
 */
(function () {
  'use strict';

  const SHOTS = [
    {
      id: 'shot-01',
      fig: '01',
      src: './screenshots/00_northstar_ep07.png',
      cat: 'northstar',
      phase: 'Gate 0 · North-Star',
      score: 'Target A',
      title: 'EP.07 Heartbeat Protocol — Live Camera North-Star',
      desc: 'Approved visual benchmark establishing the monumental 38m curved LED wall, matte RANDOM.JO booth with zero front DJ legs, wet mirror floor reflections, and crowd scale.',
      meta: '22 Dec 2026 · Concept Target',
      featured: true
    },
    {
      id: 'shot-02',
      fig: '02',
      src: './screenshots/00_northstar_ep08.png',
      cat: 'northstar',
      phase: 'Gate 0 · North-Star',
      score: 'Target B',
      title: 'EP.08 Cloud Cat Cafe — Velvet Plush North-Star',
      desc: 'Proof-of-concept direction for cute Color Bass / Baile Funk worlds: oversized 3D velvet Cat-Chefs and pastel pastries spilling off the curved LED onto the concert stage.',
      meta: '22 Dec 2026 · Concept Target',
      featured: false
    },
    {
      id: 'shot-03',
      fig: '03',
      src: './screenshots/00_concept_avatars.png',
      cat: 'northstar',
      phase: 'Gate 0 · Avatars',
      score: 'Option B',
      title: 'Neo-Low-Poly Festival Cast & Summer DJ Concept Sheet',
      desc: 'Approved stylized proportions, cool half-lidded eyes, Frost-White star-hair, summer crop top, baggy cargos, and weapon-free festival crowd attire.',
      meta: '22 Dec 2026 · Character Spec',
      featured: false
    },
    {
      id: 'shot-04',
      fig: '04',
      src: './screenshots/01_gate1_hero_shell.png',
      cat: 'gates',
      phase: 'Gate 1 · Shell',
      score: '9.1 / 10',
      title: 'Gate 1 — Hero Stage Shell & Wet Mirror Deck (v6 PASS)',
      desc: 'First verified Three.js live stage render: HDR bloom sanitizer fixed WebGL2 FBO tiles, crisp RANDOM.JO booth, full-width truss gantry, and planar mirror reflections.',
      meta: '60 FPS · 312 DC · $0 API',
      featured: false
    },
    {
      id: 'shot-05',
      fig: '05',
      src: './screenshots/02_gate2_sunset_megastage.png',
      cat: 'gates',
      phase: 'Gate 2 · Mega-Stage',
      score: '9.2 / 10',
      title: 'Gate 2C — Coachella Golden Sunset, Pyro & Live Crew',
      desc: 'Added 1-click Sunset/Night sky toggle (T), 5-burst fireworks, cold sparks, Pioneer DDJ-400 + Rekordbox laptop, MC, dancers, and diverse 10-body crowd.',
      meta: '60 FPS · 0 errors · $0 API',
      featured: false
    },
    {
      id: 'shot-06',
      fig: '06',
      src: './screenshots/03_gate5_ep08_cloud_cat_cafe.png',
      cat: 'gates',
      phase: 'Gates 3–5 · Blender',
      score: '9.1 / 10',
      title: 'Gate 5 — EP.08 Cloud Cat Cafe 3D Velvet Plush World',
      desc: 'Real Blender 5.3 .blend to .glb pipeline live in Three.js: 4 velvet Cat-Chefs and 26 bouncing marshmallows/croissants switching in 1 click (E key).',
      meta: '60 FPS · 4 GLBs · $0 API',
      featured: false
    },
    {
      id: 'shot-07',
      fig: '07',
      src: './screenshots/03_gate5_ep08_left_side.png',
      cat: 'gates',
      phase: 'Gates 3–5 · Blender',
      score: '9.1 / 10',
      title: 'Gate 5 — EP.08 Left Side Broadcast Angle',
      desc: 'Side perspective confirming depth, velvet Cat-Chef silhouettes reflecting cleanly on the wet mirror concert deck alongside the live DJ crew.',
      meta: '60 FPS · Camera 3',
      featured: false
    },
    {
      id: 'shot-08',
      fig: '08',
      src: './screenshots/04_gate6_video_led_left.png',
      cat: 'gates',
      phase: 'Gate 6 · AI Video',
      score: '9.4 / 10',
      title: 'Gate 6 — Real AI Video Crossfading Live on 38m LED',
      desc: 'First borderless 16:9 gemini-omni-1.2-flash clips streaming via dual THREE.VideoTexture crossfade with live Act-synced stage bounce lights & floor bleed.',
      meta: '58–60 FPS · $2.80 API',
      featured: false
    },
    {
      id: 'shot-09',
      fig: '09',
      src: './screenshots/05_v2_refactor_192dc_64fps.png',
      cat: 'v2',
      phase: 'V2 · Production',
      score: '9.4 / 10',
      title: 'V2 Refactor — 7.7× Faster (192 DC), 2,500 Fans & Two-Mecha Film',
      desc: 'Modularized architecture, 2-tier spatial LOD 2,500-fan GPU crowd, Fair East Asian Concept DJ, zero floating Act text, and 6-scene seamless 60s Two-Mecha loop.',
      meta: '64 FPS · 192 DC · $7.00 API',
      featured: false
    },
    {
      id: 'shot-10',
      fig: '10',
      src: './screenshots/06_coaster_optA_pure_math.png',
      cat: 'coaster',
      phase: 'GLSL Lab · Opt A',
      score: '$0 Math',
      title: 'Real-Time GLSL Roller Coaster — Option A (Pure Math Shader)',
      desc: '100% procedural fragment shader reacting at 0ms latency to live audio kick, mids, and Toneplay pitch-hue — zero pre-rendered video files.',
      meta: '0 MB video · $0 API',
      featured: false
    },
    {
      id: 'shot-11',
      fig: '11',
      src: './screenshots/06_coaster_optB_painterly_hybrid.png',
      cat: 'coaster',
      phase: 'GLSL Lab · Opt B',
      score: 'Winner 2D',
      title: 'Real-Time GLSL Coaster — Option B (Ghibli Gouache Hybrid)',
      desc: 'Combined hand-painted Studio Ghibli gouache sky/island plate with live math steel track, animated 6-car train, and beat-reactive sun prism.',
      meta: 'LED: 2D Hybrid · $0 API',
      featured: false
    },
    {
      id: 'shot-12',
      fig: '12',
      src: './screenshots/07_coaster3d_aaa_side_chase.png',
      cat: 'coaster',
      phase: '3D Coaster · AAA',
      score: '17 DC RT',
      title: 'AAA True 3D Ghibli Coaster — Side-Chase Camera',
      desc: 'Offscreen 896×504 WebGLRenderTarget mini-world with 9-step volumetric clouds, optical Gerstner ocean, weathered PBR steel track, and dual 64-sample audio-wavelength ribbons.',
      meta: 'LED: 3D Coaster · Cam A',
      featured: true
    },
    {
      id: 'shot-13',
      fig: '13',
      src: './screenshots/07_coaster3d_aaa_pov.png',
      cat: 'coaster',
      phase: '3D Coaster · AAA',
      score: '64-pt Wave',
      title: 'AAA True 3D Ghibli Coaster — Front-Seat Rider POV',
      desc: 'Banking down the drop rail into turquoise optical surf with gossamer Toneplay rainbow halos and real-time music-wavelength 3D ribbons flanking the track.',
      meta: 'LED: 3D Coaster · Cam B',
      featured: false
    },
    {
      id: 'shot-14',
      fig: '14',
      src: './screenshots/07_coaster3d_aaa_drone.png',
      cat: 'coaster',
      phase: '3D Coaster · AAA',
      score: 'PBR Island',
      title: 'AAA True 3D Ghibli Coaster — Coastal Drone Orbit',
      desc: 'Volcanic cliff-slope island populated with 512×512 procedural PBR terracotta villas, wooden pier, double-rim Ferris wheel, tropical palms, and sky-sun PMREM IBL.',
      meta: 'LED: 3D Coaster · Cam C',
      featured: false
    },
    {
      id: 'shot-15',
      fig: '15',
      src: './screenshots/08_aaa_stage_booth_closeup.png',
      cat: 'aaa',
      phase: 'AAA Stage · v2',
      score: '9.8 Booth',
      title: 'AAA Booth Close-Up — Fair East Asian Hero DJ & DDJ-400 PBR',
      desc: 'MeshPhysicalMaterial subsurface-sheen fair skin, clearcoat 1.0 glossy eyes, bloom-proof Frost-White hair, CNC powder-coated matte booth, and spun-metal DDJ-400 jogs.',
      meta: 'Camera 2 · 9.55/10 QC',
      featured: false
    },
    {
      id: 'shot-16',
      fig: '16',
      src: './screenshots/08_aaa_stage_rear_booth.png',
      cat: 'aaa',
      phase: 'AAA Stage · v2',
      score: '9.55 / 10',
      title: 'AAA Rear Booth — Unified Cargos, Sneakers & Coachella Horizon',
      desc: 'Seamless single-manifold draped ripstop cargo trousers, split-arch sneakers grounded on y=0, plus distant Coachella mountain ridges, palms, and FOH delay towers.',
      meta: 'Camera 6 · Zero Rear Seam',
      featured: false
    },
    {
      id: 'shot-17',
      fig: '17',
      src: './screenshots/08_aaa_stage_left_side.png',
      cat: 'aaa',
      phase: 'AAA Stage · v2',
      score: '9.5 Mist',
      title: 'AAA Left Side — Volumetric Floor Mist & Symmetric Monitors',
      desc: 'Animated FBM volumetric stage-edge mist pooling across the galvanized steel deck, symmetric beveled wedge monitors, and galvanized trusses.',
      meta: 'Camera 3 · 204 DC',
      featured: false
    },
    {
      id: 'shot-18',
      fig: '18',
      src: './screenshots/08_aaa_stage_hero_hud.png',
      cat: 'aaa',
      phase: 'AAA Stage · v2',
      score: '9.55 / 10',
      title: 'AAA Hero Broadcast View — Full Festival Telemetry HUD',
      desc: 'All-time highest QC score across all 6 rubric axes: Booth 9.8, LED 9.7, Composition 9.6, Material Realism 9.5, Lighting & Mist 9.5, Crowd 9.2.',
      meta: 'Camera 1 · 1,286k tris',
      featured: true
    },
    {
      id: 'shot-19',
      fig: '19',
      src: './screenshots/08_aaa_stage_neon_heart.png',
      cat: 'aaa',
      phase: 'AAA Stage · v2',
      score: '9.2 Crowd',
      title: 'AAA High Wide — Full 16:9 Neon Heart GPU Crowd Wave',
      desc: '2,500 fans forming a complete uncropped Neon Heart with zero-washout Xyloband wristbands and warm twilight sky.',
      meta: 'Camera 5 · Wave: Heart',
      featured: false
    },
    {
      id: 'shot-20',
      fig: '20',
      src: './screenshots/09_crowd_faces.png',
      cat: 'audience',
      phase: 'Audience · Cam 7',
      score: '64 FPS',
      title: 'Camera 7 — Crowd Faces (7 Smiling Expressive Hero Fans)',
      desc: 'Looking from the stage into 7 custom-sculpted Blender front-row fans cheering, smiling, waving, and recording with dedicated LED-bounce face fill and hand-anchored midground crowd phones.',
      meta: 'Camera 7 · 193 DC · 35-bone SkinnedMesh',
      featured: false
    },
    {
      id: 'shot-21',
      fig: '21',
      src: './screenshots/09_pit_pov_hud.png',
      cat: 'audience',
      phase: 'Audience · Cam 8',
      score: '65 FPS',
      title: 'Camera 8 — Pit POV (Audience Eye-Level View of DJ)',
      desc: 'Standing inside the front-row pit looking up at RANDOM.JO behind the matte booth as the 38m Two-Mecha LED wall and cold sparks tower overhead.',
      meta: 'Camera 8 · 193 DC · 0 errors',
      featured: true
    }
  ];

  const COMPARISONS = [
    {
      id: 'gate6-to-aaa',
      index: '01',
      label: '01 GATE 6 → AAA STAGE',
      before: {
        src: './screenshots/04_gate6_video_led_left.png',
        alt: 'Gate 6 Left Broadcast View with VideoTexture AI LED at 9.4/10 QC',
        title: 'Gate 6 Left Broadcast',
        meta: '9.4 / 10 · Camera 3 · VideoTexture LED',
        stamp: 'BEFORE · GATE 6'
      },
      after: {
        src: './screenshots/08_aaa_stage_left_side.png',
        alt: 'AAA Stage v2 Left Broadcast View with volumetric floor mist and PBR hardware at 9.55/10 QC',
        title: 'AAA Stage v2 Left Broadcast',
        meta: '9.55 / 10 · Camera 3 · 204 DC · Volumetric Mist',
        stamp: 'AFTER · AAA 9.55'
      },
      note: 'Identical Camera 3 angle upgraded with MeshPhysicalMaterial PBR cast, CNC matte booth, galvanized trusses, symmetric wedge monitors, and animated FBM volumetric floor mist.'
    },
    {
      id: 'shell-to-heart',
      index: '02',
      label: '02 SHELL → NEON HEART',
      before: {
        src: './screenshots/01_gate1_hero_shell.png',
        alt: 'Gate 1 Hero Stage Shell at 9.1/10 QC and 312 draw calls',
        title: 'Gate 1 Hero Shell',
        meta: '9.1 / 10 · 312 DC',
        stamp: 'BEFORE · GATE 1'
      },
      after: {
        src: './screenshots/08_aaa_stage_neon_heart.png',
        alt: 'AAA High Wide view of 2,500 fans forming a complete Neon Heart GPU crowd wave',
        title: 'AAA High Wide · Neon Heart',
        meta: '2,500-Fan GPU Crowd Wave · Zero-Washout Xylobands',
        stamp: 'AFTER · 2,500 FANS'
      },
      note: 'From early 312-draw-call base shell to 2,500 spatially LOD-batched fans forming a full uncropped 16:9 Neon Heart under a warm Coachella twilight sky.'
    },
    {
      id: 'hybrid-to-3d',
      index: '03',
      label: '03 2D HYBRID → 3D WORLD',
      before: {
        src: './screenshots/06_coaster_optB_painterly_hybrid.png',
        alt: '2D Gouache Math Hybrid roller coaster shader',
        title: '2D Gouache Math Hybrid',
        meta: 'Painted Plate + Shader · $0 API',
        stamp: 'BEFORE · 2D HYBRID'
      },
      after: {
        src: './screenshots/07_coaster3d_aaa_side_chase.png',
        alt: 'True 3D Volumetric PBR Ghibli Coaster at 17 draw calls',
        title: 'True 3D Volumetric PBR',
        meta: '17 DC Offscreen · $0 API',
        stamp: 'AFTER · 3D PBR'
      },
      note: 'Upgraded from a 2D gouache sky plate into a 17-draw-call offscreen 3D mini-world with 9-step volumetric clouds, optical Gerstner ocean, and 64-sample audio ribbons.'
    }
  ];

  const GATES = [
    {
      phase: 'Gate 0',
      milestone: 'Studio Crew & North-Star Targets',
      status: 'DONE',
      statusKind: 'pass',
      score: '10/10 Targets',
      telemetry: 'Concept Sheet + 2 Mockups',
      highlights: 'Defined EP.07 & EP.08 North-Star targets and Option B summer low-poly avatar concept sheet.'
    },
    {
      phase: 'Gate 1',
      milestone: 'Hero Stage Shell (EP.07 Base)',
      status: 'PASS (v6)',
      statusKind: 'pass',
      score: '9.1 / 10',
      telemetry: '60 FPS · 312 DC',
      highlights: '38m curved LED wall, steel trusses, solid opaque RANDOM.JO booth (zero front DJ legs), wet mirror deck, HDR bloom sanitizer.'
    },
    {
      phase: 'Gate 2',
      milestone: 'Mega-Stage, Pyro, Diverse Crowd, Crew, DDJ-400 & Sunset',
      status: 'PASS (2B+2C)',
      statusKind: 'pass',
      score: '9.2 / 10',
      telemetry: '60 FPS · 0 err',
      highlights: 'Coachella Golden Sunset / Night toggle (T), authentic Pioneer DDJ-400 + Rekordbox laptop, fireworks, cold sparks, MC & dancers.'
    },
    {
      phase: 'Gates 3–5',
      milestone: 'Auto-Cam, Blender 5.3 GLB Hero DJ & EP.08 Plush World',
      status: 'PASS (All 3)',
      statusKind: 'pass',
      score: '9.1 / 10',
      telemetry: '60 FPS · 0 err',
      highlights: 'Reproducible .blend → .glb pipeline (npm run export:blender), rigged Hero DJ + 4 velvet Cat-Chefs & 26 bouncing marshmallows/croissants.'
    },
    {
      phase: 'Gate 6',
      milestone: 'Real AI Story Video Clips on Curved 38m LED',
      status: 'PASS',
      statusKind: 'pass',
      score: '9.4 / 10',
      telemetry: '58–60 FPS · 0 err',
      highlights: 'Borderless 16:9 gemini-omni-1.2-flash clips crossfading live on curved VideoTexture LED with Act-synced wet-floor reflections.'
    },
    {
      phase: 'V2',
      milestone: 'Production Refactor, 3× Fair East Asian DJ, 2,500-Fan Waves & 6-Scene Two-Mecha Film',
      status: 'PASS',
      statusKind: 'pass',
      score: '9.4 / 10',
      telemetry: '61–64 FPS · 192 DC',
      highlights: '7.7× draw-call reduction, 2-tier spatial LOD 2,500-fan GPU crowd (6 shapes), Fair Chinese/East Asian Concept DJ, 60s seamless Two-Mecha loop, zero floating Act text.'
    },
    {
      phase: 'Coaster',
      milestone: 'Real-Time GLSL 2D Hybrid & AAA True 3D Ghibli Coastal Roller Coaster',
      status: 'PASS',
      statusKind: 'pass',
      score: 'AAA Visuals',
      telemetry: '17 DC offscreen · $0 API',
      highlights: 'Live Toneplay pitch-hue & 64-sample audio-wavelength 3D ribbons, 9-step volumetric clouds, optical Gerstner ocean, PBR villas/pier/Ferris wheel, 3 auto-switching cams.'
    },
    {
      phase: 'AAA Stage',
      milestone: 'AAA Stage Hardware, Character PBR & Coachella Horizon',
      status: 'PASS',
      statusKind: 'pass',
      score: '9.55 / 10',
      telemetry: '204 DC · 1,286k tris',
      highlights: 'All-time high QC: MeshPhysicalMaterial subsurface skin & clearcoat eyes, CNC powder-coat booth, volumetric stage mist, desert ridges/palms, zero-washout Xylobands.'
    },
    {
      phase: 'Audience POV',
      milestone: '7 Expressive Front-Row Hero Fans + Crowd Faces (7) & Pit POV (8)',
      status: 'VERIFIED',
      statusKind: 'live',
      score: 'Live Capture',
      telemetry: '64–65 FPS · 193 DC',
      highlights: '35-bone single-SkinnedMesh smiling front-row fans + LED bounce fill + Pit POV looking up at DJ & 38m LED wall.'
    },
    {
      phase: 'GitHub & Gate 7',
      milestone: 'GitHub Repo Refactor → 1080p/60fps MP4 & Live SG Gig Mode',
      status: 'NEXT UP',
      statusKind: 'next',
      score: '—',
      telemetry: 'Queued',
      highlights: 'Split Vite vendor chunks, fix midground phone height, add README/LFS hygiene, push to GitHub; then record real DJ mix & unlock Gate 7 exporter.'
    }
  ];

  const LANES = [
    { id: 'done', index: '01', title: 'Completed', accent: 'pass' },
    { id: 'github', index: '02', title: 'GitHub Refactor', accent: 'signal' },
    { id: 'show', index: '03', title: 'Content & Live Show', accent: 'neutral' },
    { id: 'lab', index: '04', title: 'Creative Lab', accent: 'neutral' }
  ];

  const DEFAULT_ROADMAP = [
    {
      id: 'done-1',
      lane: 'done',
      done: true,
      title: 'Gates 0–6: Reusable 38m LED Stage, Blender GLBs & AI Video Wall',
      note: 'Solid RANDOM.JO booth, DDJ-400 + Rekordbox laptop, Golden Sunset, EP.08 plush world, 60s seamless Two-Mecha film.',
      owner: 'Engine Core'
    },
    {
      id: 'done-2',
      lane: 'done',
      done: true,
      title: 'V2 Production Refactor (192 DC · 64 FPS) & 2,500-Fan GPU Waves',
      note: '7.7× draw-call reduction, 2-tier spatial LOD crowd, 6 beat-synced shapes, Fair Chinese/East Asian Concept DJ.',
      owner: 'Performance'
    },
    {
      id: 'done-3',
      lane: 'done',
      done: true,
      title: 'Real-Time GLSL 2D Hybrid + AAA True 3D Ghibli Roller Coaster ($0 API)',
      note: '9-step volumetric clouds, optical Gerstner ocean, PBR island villas, live Toneplay pitch-hue & 64-sample audio ribbons.',
      owner: 'Real-Time Math'
    },
    {
      id: 'done-4',
      lane: 'done',
      done: true,
      title: 'AAA 9.55/10 Stage & Character PBR + Audience Cameras (7 & 8)',
      note: 'MeshPhysicalMaterial DJ/Crew, CNC booth, volumetric floor mist, 7 smiling Hero Fans (Cam 7) & Pit POV (Cam 8).',
      owner: 'Visual Polish'
    },
    {
      id: 'done-5',
      lane: 'done',
      done: true,
      title: 'AI-Assisted Cue Points Completed Across 48 Tracks',
      note: 'Rekordbox grids & hot cues prepped across Season 1 tracklists — ready for rough-cut mixes.',
      owner: 'RANDOM.JO'
    },
    {
      id: 'gh-1',
      lane: 'github',
      done: true,
      title: 'Vite Vendor Code-Splitting & CrowdPhones Hand-Anchor Polish',
      note: 'Split three-core / three-addons chunks (zero build warnings) and seated midground phones flush in fan hands for Camera 7.',
      owner: 'GitHub Prep'
    },
    {
      id: 'gh-2',
      lane: 'github',
      done: true,
      title: 'Repo Hygiene: Root README.md, .gitignore, .gitattributes & Git Init',
      note: 'Clean GitHub-ready repository with setup guide, shortcuts, Blender pipeline, and initial commit ready to push.',
      owner: 'GitHub Prep'
    },
    {
      id: 'gh-3',
      lane: 'github',
      done: false,
      title: 'Connect GitHub Remote & Enable GitHub Pages for Progress Dossier',
      note: 'Run git remote add origin <repo-url> && git push -u origin main; optionally publish docs/ via GitHub Pages.',
      owner: 'RANDOM.JO'
    },
    {
      id: 'show-1',
      lane: 'show',
      done: false,
      title: 'Wks 1–2 (Dec 24 – Jan 6): Rough-Cut Basic Mixes for All 10 Story Sets',
      note: 'Lock song order, BPM curves, and 16/32-bar phrasing across all 10 sets; pick Top 2–3 flagship stories.',
      owner: 'RANDOM.JO'
    },
    {
      id: 'show-2',
      lane: 'show',
      done: false,
      title: 'Wks 3–4 (Jan 7 – Jan 20): Transition Polish on DDJ-400',
      note: 'Drill clean EQ bass swaps, Baile Funk vocal cuts, loop-roll builds, echo-outs, and Baile Funk ↔ Color Bass bridges.',
      owner: 'Month of Craft'
    },
    {
      id: 'show-3',
      lane: 'show',
      done: false,
      title: 'Wks 5–6 (Jan 21 – Feb 3): Toneplay Mastery & Flagship One-Takes',
      note: 'Practice 3–4 signature hot-cue Toneplay transitions (slow → clean → full tempo) and record 2 tight flagship sets.',
      owner: 'Month of Craft'
    },
    {
      id: 'show-4',
      lane: 'show',
      done: false,
      title: 'Wks 7–10 (Feb 4 – Mar 5): Gate 7 Exporter & Online Fanbase Flywheel',
      note: 'Ship 1 full 1080p/60fps YouTube AV Episode every 2 weeks + 2–3 vertical Toneplay shorts/wk (TikTok, Reels, XHS) before any live bookings.',
      owner: 'Online Growth'
    },
    {
      id: 'lab-1',
      lane: 'lab',
      done: false,
      title: 'MIDI / Toneplay Live Note-Trigger Visual Hooks',
      note: 'Map DDJ-400 performance pads or live pitch shifts directly to pyro bursts, coaster speed boosts, and rainbow prisms.',
      owner: 'Creative Lab'
    },
    {
      id: 'lab-2',
      lane: 'lab',
      done: false,
      title: 'EP.08 Cloud Cat Cafe & Season 1 Real-Time Worlds (Stories 1, 2 & 6)',
      note: 'Build modular world presets inside src/worlds/ + selective $4.20 character-locked 6-scene AI cinema loops.',
      owner: 'Creative Lab'
    },
    {
      id: 'lab-3',
      lane: 'lab',
      done: false,
      title: 'Live SG Debut Mode (June 2027+ — Once Online Fanbase Is Built)',
      note: 'Full-screen HDMI LED output driven by live Rekordbox audio input for debut Singapore live set.',
      owner: 'Future Live'
    }
  ];

  const CONTROLS = [
    { key: '1–6', action: 'Hero, Booth, Sides, High, Rear', emphasis: false },
    { key: '7', action: 'Crowd Faces (Smiling Fans)', emphasis: true },
    { key: '8', action: 'Pit POV (Crowd Eye-Level)', emphasis: true },
    { key: 'V', action: 'LED: Video → 3D → 2D → Plate', emphasis: false },
    { key: 'W', action: '6 GPU Crowd Wave Shapes', emphasis: false },
    { key: 'C', action: 'Next Scene (Two-Mecha Loop)', emphasis: false },
    { key: 'E', action: 'Switch EP.07 ↔ EP.08 Plush', emphasis: false },
    { key: 'T', action: 'Sunset ↔ Night Sky Toggle', emphasis: false },
    { key: 'A', action: 'Auto-Cam Broadcast Director', emphasis: false },
    { key: 'O', action: 'DJ Outfit: Frost White / Obsidian', emphasis: false },
    { key: 'F / P', action: 'Sky Fireworks / Cold Sparks', emphasis: false },
    { key: 'Space', action: 'Play / Pause Audio Mix', emphasis: false },
    { key: 'H / R', action: 'Toggle HUD / Reset Orbit', emphasis: false }
  ];

  const ARCHITECTURE_TREE = [
    'stage-engine/',
    '├── src/',
    '│   ├── config/      # cameras.ts (8 cams), episodes.ts, stage.ts',
    '│   ├── core/        # Engine.ts, AudioEngine.ts (64-pt wave + Toneplay),',
    '│   │                # GeometryOptimizer.ts, Pipeline.ts, SkySystem.ts',
    '│   ├── stage/       # MainStage, LedWall (crossfade + RT), WetDeck,',
    '│   │                # Booth, LightingRig, stagePbrTextures.ts',
    '│   ├── entities/    # HeroDj, StageCrew, HeroFans (35-bone SkinnedMesh),',
    '│   │   └── crowd/   # CrowdSystem (2,500 LOD), CrowdWaves, CrowdPhones',
    '│   ├── worlds/      # Coaster3DWorld.ts (17 DC PBR + volumetric clouds),',
    '│   │                # coasterPbrTextures.ts, Coaster2DHybrid',
    '│   ├── effects/     # PyroSystem, AtmosphereFx (volumetric floor mist)',
    '│   ├── episodes/    # EpisodeManager, Ep08PlushWorld',
    '│   └── ui/          # HudController.ts',
    '├── blender/         # .py builders, .blend sources, preview renders',
    '├── public/assets/   # models (.glb), videos (6×10s MP4), plates, audio',
    '└── docs/            # progress-dashboard.html',
    '    ├── dashboard/   # styles.css, data.js, app.js (zero-dep modular UI)',
    '    └── screenshots/ # 21 verified milestone PNG captures'
  ].join('\n');

  const BUDGET = {
    spentUsd: 9.80,
    poolUsd: 15000.00,
    remainingUsd: 14990.20,
    usedPct: 0.07,
    remainingPct: 99.93,
    expires: '30 APR 2027',
    buckets: [
      {
        index: 'BUCKET 01',
        name: 'Google Cloud API Credits',
        spent: '$9.80',
        remaining: '$14,990.20 / $15,000.00 remaining (99.93% untouched)',
        scope: 'Gemini Omni 1.2 Flash AI video generation (Gate 6 4×10s = $2.80 + V2 6-scene Two-Mecha 100s = $7.00). Real-time GLSL/3D Coaster & Blender assets cost $0.',
        note: 'A full 10-min AI episode (~24 clips) costs ~$17–$25.'
      },
      {
        index: 'BUCKET 02',
        name: 'Antigravity Coding Compute',
        spent: '~$65–$75 est.',
        remaining: 'One-time engine build cost',
        scope: 'Multi-agent Three.js architecture, Blender 5.3 Python sculpting, GLSL shaders, PBR textures, and browser QC iterations across Gates 0–6 + V2 + AAA + Hero Fans.',
        note: 'Future episodes reuse this stage engine with near-zero engineering overhead.'
      }
    ]
  };

  window.RANDOMJO_DASHBOARD_DATA = {
    SHOTS,
    COMPARISONS,
    GATES,
    LANES,
    DEFAULT_ROADMAP,
    CONTROLS,
    ARCHITECTURE_TREE,
    BUDGET
  };
})();
