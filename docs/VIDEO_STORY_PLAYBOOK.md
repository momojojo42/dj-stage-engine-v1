# RANDOM.JO — Big-Screen Visual Playbook & Creative Roadmap

Saved directly inside `stage-engine/docs/` as the repeatable blueprint for all future `RANDOM.JO` DJ/VJ episodes (`EP.01–EP.10` and live Singapore sets).

---

## Track 1 — Proven AI Video Story Formula (`~$4.20` per 60s Seamless Arc)

Validated on `EP.07 Heartbeat Protocol` (**Visual QC `9.6 / 10`**, 6/6 clips succeeded on attempt 1, zero white Anyma bots, zero IP filter blocks).

### The 6-Part Winning Formula
1. **Lock Original Character IP First (`$0` before video spend):**
   - Establish 1 master character reference sheet with unmistakable original silhouettes (avoid look-alikes of existing IP such as circular chest arc-reactors or generic white human-faced androids).
   - Anchor all scene keyframes directly to that master reference so armor, proportions, and colors stay 100% consistent across all camera angles.
2. **Real Two-Character Relationship & Story Arc (Zero Frozen-Pose Filters):**
   - Give 2 characters an emotional 6-beat narrative (*Distant Signals → Trapped Behind Glass → Shoulder-Grip Pact & Hand-Grab Blast → Shattering Free Together → Golden Sunrise Fingertip Union → Twilight Reset*).
   - Strong visual acting eliminates the need for floating 3D Act transition text banners.
3. **Camera Angle Variety + Selective Audience-Interaction Payoffs:**
   - Alternate framing across scenes: **Wide 3/4 Establishing (S1) → Front-Facing Glass Tension (S2) → Low-Angle 3/4 Side Emotion (S3) → Forced-Perspective Front Breakthrough (S4) → Sweeping 3/4 Wide Climax (S5) → Pull-Back Wide Reset (S6)**.
   - Reserve front-facing "pressing/breaking through the screen toward the audience" shots specifically for **tension** and **peak drops** so audience interaction hits 10× harder.
4. **Engineered Transitions & True Seamless Loop:**
   - Prompt each scene's ending camera move and color temperature to flow directly into the next scene's opening (and cool Scene 6's palette back into Scene 1's opening atmosphere for an invisible loop).
   - In `src/stage/LedWall.ts`, pre-warm the incoming clip `1.6s` early and dissolve smoothly over `0.95s` so there are zero hard cuts or black frames.
5. **Pure Full-Bleed Cinema Inside the MP4, Real Concert Physics Outside:**
   - Keep AI video 100% pure world cinema (zero fake stage, DJ booth, crowd, or text inside the footage).
   - Let Three.js handle the 38m curved LED wall, real-time planar wet-floor mirror reflections, per-scene stage/floor color bleed, and 2,500-fan GPU Xyloband wave choreography.
6. **Repeatable Production Steps:**
   - **Step 1 (`$0`):** Master character reference → inspect & approve.
   - **Step 2 (`$0`):** Generate 6 varied-angle starting keyframes anchored to the master reference → visually QC story flow before spending video credits.
   - **Step 3 (`~$4.20`):** Animate each approved keyframe with `gemini-omni-1.2-flash` (`16:9`, `720p`, `10s`, `"Use this image as the starting frame. In a single unbroken continuous cinematic shot with no scene cuts: ..."`).
   - **Step 4 (`$0`):** Drop MP4s into `public/assets/videos/` + update `public/assets/cues/cue_sheet.json` → renders locally forever at `60+ FPS`.

---

## Track 2 — Next Creative Frontier: Real-Time Math Shaders (GLSL) + Toneplay Sync (`$0`, `< 5 KB`, Infinite Length)

Parked for exploration right after your first 10-minute practice mix!

### Validated A/B Winner — Option B: Painterly Hybrid (`$0` API Credits, Infinite Length)
- **Proven on Ghibli Summer Roller Coaster (`LED: Hybrid Coaster`):** 1 seamless hand-painted gouache coastal-sky backdrop (`$0` via Nano Banana, zero tracks/cars inside the plate) layered behind **100% real-time GLSL math** for the music-wave undulating coral-gold X-truss track, articulated 6-car yellow train, cheering hands-up riders, and Toneplay-reactive diagonal rainbow sunburst.
- **Why Hybrid Beat Pure Math:** Authentic hand-painted Makoto Shinkai / Studio Ghibli brushwork *combined* with `0ms` live audio/Toneplay math physics and infinite non-repeating runtime at `$0` video API cost.

### Why Real-Time Math Visuals Fit `RANDOM.JO` Perfectly
- **Zero File Bloat & `$0` API Credits:** Pure GLSL fragment shaders (raymarching, signed-distance-field geometry, fluid/plasma waves, neon ribbons, fractal portals) run at `< 5 KB` of code and never repeat or run out of footage — even across a 40–60 minute live set.
- **0ms Real-Time Music-Wave Reactivity:** Every pixel reacts directly to live Web Audio FFT bands (`sub-bass`, `kick transient`, `vocal mids`, `hi-hat shimmer`) instead of playing a pre-baked timeline.
- **Toneplay Pitch-Reactive Mode (DDJ-400 Hot-Cue / Melody Sync):**
  - Track dominant live musical pitch / chroma bins (`C, C#, D ... B` via real-time Web Audio pitch/chroma analysis) so every **Toneplay hot-cue note** you tap on your DDJ-400 fires an instant matching **color burst, geometric ripple, 3D laser chord, and 2,500-fan Xyloband wave**!
- **Best-of-Both-Worlds Hybrid Set Architecture:**
  - Because `LedWall.ts` already runs a custom dual-slot GLSL `ShaderMaterial`, a single 10-minute set can **crossfade smoothly between AI Story Cinema (Track 1)** for story intros/drops and **Real-Time Math / Toneplay Shaders (Track 2)** for technical DJ transitions, toneplay showcases, and live improvisations!

---

## Next Action When Ready
1. Practice and record a clean **10-minute DJ mix** on Pioneer DDJ-400 + Rekordbox (including any Toneplay transitions you love!).
2. Drop the MP3 onto `http://127.0.0.1:5188/` to feel the stage live, then decide the exact blend of **AI Story Video (Track 1)** + **Real-Time Math / Toneplay Shaders (Track 2)** + **Gate 7 1080p/60fps MP4 Export**.
