import type { ProgressLogRecord } from '../types/studio';

export interface CostLedgerSummary {
  googleCloudSpentUsd: number;
  googleCloudPoolUsd: number;
  localComputeEstimateLabel: string;
  activeMilestoneLabel: string;
  peakVisualQcScore: string;
  baselinePerformance: string;
}

export const COST_LEDGER_SUMMARY: CostLedgerSummary = {
  googleCloudSpentUsd: 9.8,
  googleCloudPoolUsd: 15000,
  localComputeEstimateLabel: '~$65–$75 one-time engine build',
  activeMilestoneLabel: 'M1–M5 & M8 Complete · Public Creator Stage Ready',
  peakVisualQcScore: '9.55 / 10 (AAA Stage PBR)',
  baselinePerformance: '64–65 FPS · 193–204 DC · 1.3M tris'
};

export const BUILTIN_PROGRESS_ENTRIES: readonly ProgressLogRecord[] = [
  {
    id: 'builtin-m8',
    ownerId: 'system',
    gateCode: 'M8',
    title: 'Live Webcam Chroma-Key Behind Booth, Track ID Overlay & Persistent MIDI',
    category: 'recording',
    status: 'completed',
    metricLabel: 'Webcam PIP · Track ID · Audio Guide',
    notes:
      'Added 3D live webcam plane directly behind the festival decks with real-time green-screen chroma-key cutout, mirror/scale/height controls, Performer Mode toggle (3D Avatar / Live Webcam / Empty Booth), lower-left Track ID "Now Playing" broadcast overlay, localStorage-persisted MIDI pad bindings, and an inline 30-second Live Audio Routing Guide.',
    isBuiltIn: true,
    timestampLabel: '2026-12-25',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-m5',
    ownerId: 'system',
    gateCode: 'M5',
    title: 'Multi-DJ Identity, PNG/SVG Booth Logo & 3-Step Quick Setup',
    category: 'stage',
    status: 'completed',
    metricLabel: 'PNG/SVG Booth · 30s Onboarding',
    notes:
      'Enabled custom transparent PNG/SVG logo uploads rendered directly on the illuminated front DJ booth, added a skippable 3-step Quick Setup card on Stage (re-openable anytime), and replaced internal dev labels across Admin Studio with clean creator copy.',
    isBuiltIn: true,
    timestampLabel: '2026-12-25',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-m1',
    ownerId: 'system',
    gateCode: 'M1',
    title: 'Stage / Admin Split, Visible Progress Log & Firebase Foundation',
    category: 'stage',
    status: 'completed',
    metricLabel: 'Live Sync · Firestore + Vault',
    notes:
      'Separated full-screen Stage Output (/stage) with transparent floating waveform from Admin Studio (/admin), added BroadcastChannel dual-tab live sync, dynamic Booth Stage Name & signage colors, Google Auth + Firestore persistence, lazy IndexedDB Asset Vault, and visible Progress Log.',
    isBuiltIn: true,
    timestampLabel: '2026-12-24',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-m2',
    ownerId: 'system',
    gateCode: 'M2',
    title: 'DJ Avatar Customizer, Custom 3D Stage Model Slot & Scene Importer',
    category: 'stage',
    status: 'completed',
    metricLabel: 'PBR + GLB + LED/HDR + JSON',
    notes:
      'Built live bloom-safe PBR Avatar Style Studio + auto-grounded .glb avatar loader, 4 booth surface finishes, Custom 3D Stage .glb loader (Overlay / Replace Truss / Replace All + Scale/XYZ/Rotate transforms), LED Video/Image & HDR Skybox Scene Importer, and validated JSON Scene Pack export/import.',
    isBuiltIn: true,
    timestampLabel: '2026-12-24',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-m3',
    ownerId: 'system',
    gateCode: 'M3',
    title: '3-Mode DJ Audio Reactor (Demo + Preload + Live Vocal/Bass/Drum)',
    category: 'audio',
    status: 'completed',
    metricLabel: '5-Band FFT · Mic / Line-In / Tab',
    notes:
      'Upgraded Web Audio engine to 2048-point FFT 5-band spectral separation (Sub-Bass, Drum Flux, Vocal Prominence, Melody, Highs) with Demo / Preload / Live Mic & System Tab capture, warm DJ vocal spotlight, Tap BPM & beatgrid nudge, and per-band sensitivity calibration.',
    isBuiltIn: true,
    timestampLabel: '2026-12-24',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-m4',
    ownerId: 'system',
    gateCode: 'M4',
    title: 'Multi-Format Camera Recording Suite & Advanced Bedroom DJ Controls',
    category: 'recording',
    status: 'completed',
    metricLabel: '16:9 · 9:16 · 3:4 · Macros · MIDI',
    notes:
      'Added lazy-loaded WebGL + Audio MediaRecorder for YouTube 16:9, TikTok/Reels 9:16, and Xiaohongshu 3:4 with safe-area monitor framing guides, Auto-Director cuts, GPU Performance Tiers (Laptop Safe / Balanced / Ultra), 8 one-tap Show Macro Pads (Shift+1–8), and lazy Web MIDI controller bridge.',
    isBuiltIn: true,
    timestampLabel: '2026-12-24',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-pov',
    ownerId: 'system',
    gateCode: 'POV',
    title: 'Expressive Front-Row Hero Fans (35-Bone SkinnedMesh) & Audience Cams',
    category: 'engine',
    status: 'completed',
    metricLabel: '64–65 FPS · 193 DC · Cams 7–8',
    notes:
      '7 custom-sculpted expressive front-row fans rendered in one SkinnedMesh plus Crowd Faces (Cam 7) and Pit POV (Cam 8) looking up at the DJ booth and 38m curved LED wall.',
    isBuiltIn: true,
    timestampLabel: '2026-12-23',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-aaa',
    ownerId: 'system',
    gateCode: 'AAA',
    title: 'AAA 3D Ghibli Coastal Coaster & Stage/Character PBR Polish',
    category: 'engine',
    status: 'completed',
    metricLabel: '9.55 / 10 QC · 204 DC',
    notes:
      'Offscreen 17 DC 3D Coaster mini-world with volumetric clouds & optical Gerstner ocean, MeshPhysicalMaterial subsurface-sheen Hero DJ/Crew, CNC powder-coat booth, and volumetric stage-edge mist.',
    isBuiltIn: true,
    timestampLabel: '2026-12-23',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-v2',
    ownerId: 'system',
    gateCode: 'V2',
    title: 'Production Refactor (7.7x Faster), 2,500-Fan GPU Waves & Two-Mecha Film',
    category: 'engine',
    status: 'completed',
    metricLabel: '9.4 / 10 QC · 192 DC · 64 FPS',
    notes:
      'Modularized engine architecture, 2-tier spatial LOD 2,500-fan crowd with 6 GPU wave formations, Fair East Asian Concept DJ, and 6-scene seamless Two-Mecha LED loop.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$7.00'
  },
  {
    id: 'builtin-g6',
    ownerId: 'system',
    gateCode: 'Gate 6',
    title: 'Real AI Story Clips Live on Curved 38m 3D LED Wall',
    category: 'stage',
    status: 'completed',
    metricLabel: '9.4 / 10 QC · 58–60 FPS',
    notes:
      'Borderless 16:9 story video clips streaming via dual THREE.VideoTexture smoothstep crossfade with act-synced stage bounce lights and wet mirror floor bleed.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$2.80'
  },
  {
    id: 'builtin-g35',
    ownerId: 'system',
    gateCode: 'Gates 3–5',
    title: 'Auto-Cam Director, Blender GLB Hero DJ & EP.08 Cloud Cat Cafe World',
    category: 'engine',
    status: 'completed',
    metricLabel: '9.1 / 10 QC · 60 FPS',
    notes:
      '7-angle automated camera rail director, rigged Blender 5.3 GLB Hero DJ with named pivots, and 1-click EP.08 velvet plush 3D world.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-g2',
    ownerId: 'system',
    gateCode: 'Gate 2',
    title: 'Mega-Stage, Pyro, Diverse Crowd, Live Crew, Pioneer DDJ-400 & Sunset',
    category: 'stage',
    status: 'completed',
    metricLabel: '9.2 / 10 QC · 60 FPS',
    notes:
      'Full-scale festival truss rig, 5-burst fireworks, cold sparks, Pioneer DDJ-400 + Rekordbox laptop, live crew/MC/dancers, and Golden Sunset / Night toggle.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-g1',
    ownerId: 'system',
    gateCode: 'Gate 1',
    title: 'Hero Stage Shell, Solid Booth & Wet Mirror Concert Deck',
    category: 'engine',
    status: 'completed',
    metricLabel: '9.1 / 10 QC · 312 DC',
    notes:
      'Verified Three.js live stage foundation with HDR bloom sanitizer firewall, zero-front-leg opaque DJ booth, and planar wet-deck mirror reflections.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$0.00'
  },
  {
    id: 'builtin-g0',
    ownerId: 'system',
    gateCode: 'Gate 0',
    title: 'Visual North-Star Benchmarks & Neo-Low-Poly Cast Concept Sheet',
    category: 'stage',
    status: 'completed',
    metricLabel: '10 / 10 Targets',
    notes:
      'Approved EP.07 Heartbeat Protocol and EP.08 Cloud Cat Cafe live-camera visual benchmarks plus Option B avatar proportions.',
    isBuiltIn: true,
    timestampLabel: '2026-12-22',
    apiCostLabel: '$0.00'
  }
];
