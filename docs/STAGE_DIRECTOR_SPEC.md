# RANDOM.JO — Gate 1 Stage Director Technical & Art Direction Spec
**Gate:** 1 — Hero Stage Shell (`EP.07 Heartbeat Protocol` Base)  
**North-Star Target A:** `/Users/momo/.gemini/antigravity/brain/e4b1a342-be34-451c-8156-61d3a243207f/randomjo_heartbeat_protocol_target_final_1797914669855.png`  
**Quality Bar:** >= 9.0/10 vs Target A on first build (Coachella / Anyma cinema lighting; ZERO cheap plastic WebGL or flat Unity/Roblox look).

---

## 1. Non-Negotiable Brand & Visual Rules
1. **Solid Enclosed Booth:** Matte-black dark gunmetal architectural DJ booth, 100% opaque on all 4 sides + top + bottom. **ZERO DJ legs or open table framing visible from any camera angle.**
2. **Crisp `RANDOM.JO` Logo:** Razor-sharp glowing electric-cyan (`#38F8FF`) geometric sans-serif signage centered on the front booth face, clean selective bloom, **ZERO clipping or crowd occlusion**.
3. **Anonymous Hooded DJ:** Silhouette strictly from chest/shoulders/hood up (`y = 1.55m` to `2.55m`), hands hovering over Pioneer CDJ decks, backlit by the LED climax. **ZERO geometry authored below `y = 1.55m`.**
4. **Authored Structural Rigging:** Overhead box-trusses and L/R vertical towers MUST use diagonal cross-braced tubular steel lattice (`InstancedMesh` chords + struts + diagonals) — **NEVER solid boxes.**
5. **Clean Capture Mode:** Minimal HUD must auto-hide when `?clean=1` is present in the URL (and toggle via `H` key).

---

## 2. Coordinate System, Hero Camera & Frustum Lock
- **Units:** `1 Three.js unit = 1 meter`. Stage deck surface = `y = 0.0m`. `+Z` = toward audience/camera, `-Z` = upstage toward LED wall, `X = 0` = dead center.
- **Hero Camera (Default Gate 1 Lock):**
  - `PerspectiveCamera(44, width / height, 0.2, 180)`
  - Position: `(0, 2.35, 11.2)` | Target: `(0, 4.90, -10.0)`
  - Subtle interactive orbit/dolly allowed via `OrbitControls` (disabled in `?clean=1` or locked until user drags, with `R` to reset to Hero POV).
- **Verified 16:9 Hero Frustum Bounds (DO NOT BREAK):**
  - Top frustum ray: `y_top(z) = 2.35 + (11.2 - z) * 0.5510`
  - Bottom frustum ray: `y_bot(z) = 2.35 - (11.2 - z) * 0.2706`
  - Horizontal half-width: `x_half(z) = (11.2 - z) * 0.7183`
  - All Z/Y placements below are ray-verified against these exact bounds so truss, towers, blinders, halo ring, booth, and crowd match Target A's exact 16:9 silhouette.

---

## 3. Scene Architecture & Exact Stage Specs

### 3.1 Curved Main LED Wall (`CurvedLedWallFactory.ts`)
- **Geometry:** Custom concave inward-facing cylindrical arc `BufferGeometry` (64 horizontal × 24 vertical segments) centered on cylinder axis `(0, y, +16.0)`:
  - Radius `R = 26.0m`, Arc Width `= 23.2m` (`halfAngle = 0.4462 rad ≈ 25.56°`).
  - Center point sits at `(0, y, -10.0m)`; outer edges wrap forward to `x = ±11.22m, z = -7.45m` (~83% of 16:9 frame half-width, leaving crisp side margins for line arrays & blinder towers).
  - Height `= 11.8m`, bottom at `y = 0.60m`, top at `y = 12.40m` (sits cleanly inside frame across entire arc, leaving top strip for overhead truss).
  - **Normals & UVs:** Normals point inward toward `(0, y, +16.0)`. `u` runs strictly `0 → 1` left-to-right (NEVER mirrored); `v` runs `0 → 1` bottom-to-top.
  - **LED Plinth & Backing Frame:** Matte-black steel lower riser plinth (`y = 0.0m` to `0.60m`, curved to match wall footprint) + dark recessed outer bezel frame (`0.18m` thick) so wall edges read as physical LED touring cabinets.
- **EP.07 Heartbeat Protocol Base Visuals & Shader (`ShaderMaterial`):**
  - **Base Plate (`2048×1024` CanvasTexture, swappable via URL/video hook for Gate 6):** Layered cinema-grade procedural painting of EP.07 Heartbeat Protocol:
    - Storm-clouded dramatic dusk sky splitting at center into a blazing molten-gold/amber sunset horizon (`#FFB84D` / `#FFF3C4`) clashing with electric cyan (`#38F8FF`) storm lightning.
    - Silhouetted rain-drenched futuristic city skyscrapers lining the lower horizon with tiny glowing cyan/warm skyscraper windows.
    - Twin monumental mecha silhouettes flanking left and right, leaning in to touch fingertips at dead center (`u = 0.50, v = 0.56`): left crimson-red weathered armor mecha (`#B8222B` with cyan visor & cyan wrist energy shackle + dangling dark steel chain), right gunmetal-steel mecha (`#4E5D6C` with glowing cyan circular chest reactor, gold visor, cyan wrist shackle + dangling chain).
    - Central blinding cyan-left / gold-right energy spark & jagged lightning tendrils radiating from the touching fingertips.
  - **Live LED Wall GLSL Fragment Shader Enhancements:**
    - Subtle animated storm lightning crackle & breathing central clash intensity (`uTime`).
    - Ultra-fine physical **LED pixel-pitch micro-grid + cabinet seam lines** (`~16×8` subtle dark cabinet joints + fine RGB subpixel scanline attenuation only noticeable up close, never muddy moiré).
    - **Selective HDR Emissive Curve:** Dark clouds & mecha armor stay `< 0.72` luminance (NO bloom washout); only the central clash flare, chest reactor, visors, and wrist shackles push to `1.15–1.65` luminance to trigger clean `UnrealBloomPass`.
  - **LED Color-Bleed Lighting:** 3 strategically placed stage bounce `PointLight`s in front of the LED wall casting real dynamic reflection/specular wash onto the wet stage deck, DJ booth bevels, and crowd rim:
    - Center Clash Light: `(0, 4.5, -6.5)`, color `#FFE4B5`, intensity `14`, distance `28`, decay `1.6`
    - Left Cyan Wash: `(-6.5, 4.0, -6.0)`, color `#29F2FF`, intensity `12`, distance `26`, decay `1.6`
    - Right Gold/Warm Wash: `(+6.5, 4.0, -6.0)`, color `#FFAD42`, intensity `11`, distance `26`, decay `1.6`

### 3.2 Overhead Steel Box-Truss Rig, Vertical Blinder Towers & Line Arrays (`TrussRigFactory.ts`)
- **Material (`trussSteel`):** `MeshStandardMaterial({ color: 0x161a20, metalness: 0.85, roughness: 0.36 })` — catches subtle cyan/gold rim highlights so the lattice reads clearly against dark night sky.
- **Authored Tubular Lattice Helper (`buildBoxTrussSegment`):**
  - Cross-section `0.72m × 0.72m`. 4 main corner chords (`radius: 0.032m`), square cross-frames every `0.9m`, and alternating diagonal web lacing tubes (`radius: 0.018m`) on all 4 faces — merged or batched into `InstancedMesh` (low draw calls!).
- **Rig Layout:**
  - **Main Overhead Horizontal Truss:** Spans `x = -15.5m` to `+15.5m` at `y = 12.95m, z = -8.8m` (verified at top `94%–100%` of hero 16:9 frame!).
  - **Secondary Rear/Mid Depth Trusses:** Parallel overhead truss at `y = 13.6m, z = -10.5m` + forward lighting bridge at `y = 11.4m, z = -5.6m` (just skimming upper perspective) + side tie-trusses at `x = ±13.45m` connecting front-to-back.
  - **Overhead Moving-Head Fixtures:** 10 detailed silhouettes (U-yoke + cylindrical lamp head + subtle glowing front lens disc) underslung along the main overhead truss (`x = -10.8m` to `+10.8m`, `y = 12.35m, z = -8.6m`).
  - **Left & Right Vertical Lighting Towers:** Vertical `0.72m` box-truss towers at `x = ±13.45m, z = -8.6m`, spanning `y = 0.0m` to `13.2m` (anchoring directly into the main overhead truss).
  - **3 Stacked Warm-White LED Blinder Pods per Side (Signature Target A Detail):**
    - Mounted inboard on each vertical tower at `x = ±13.15m, z = -8.35m` at heights **`y = 3.8m`, `y = 7.0m`, `y = 10.2m`** (6 pods total).
    - Each pod: matte-black rectangular housing (`0.95m W × 0.50m H × 0.35m D`) angled `18°` inward toward center stage, recessed interior holding a 4×2 grid of warm-white HDR LED cells (`color: #FFF4DC`, `emissiveIntensity: 2.8`), backed by a soft additive volumetric halo sprite (`AdditiveBlending`) so each pod radiates Coachella-grade warm halation through the haze!
  - **Left & Right Curved Hanging Line-Array Speaker Clusters:**
    - Suspended at `x = ±11.75m, z = -7.6m`, top rigging bumper at `y = 12.1m`, curving J-array of **9 beveled matte-black wedge cabinets** descending to `y = 8.3m` (cabinet width `0.95m`, height `0.36m`, depth `0.58m`, progressive downward tilt `2° → 26°`, subtle gunmetal side rigging links catching cyan/warm specular edge highlights). Verified NOT to occlude the blinder pods!

### 3.3 Solid Matte-Black `RANDOM.JO` DJ Booth & Anonymous Hooded DJ (`DjBoothFactory.ts`)
- **Booth Enclosure (100% Solid & Opaque):**
  - Centered at `(0, 0, -1.5m)`.
  - Main monolithic shell: `width = 5.20m`, `height = 1.55m`, `depth = 1.40m` (front face at `z = -0.80m`, back face at `z = -2.20m`).
  - **Authored Architectural Detailing (NOT a plain cube):**
    - Brushed dark gunmetal main body (`color: 0x0b0d11`, `metalness: 0.45`, `roughness: 0.58`, subtle procedural micro-brushed metal roughness map).
    - Recessed front face panel (`4.88m × 1.28m`, inset `0.04m`) framed by crisp beveled anodized metallic edge trim (`0.08m` wide chamfered border, `color: 0x1e242d`, `metalness: 0.85`, `roughness: 0.28`) + recessed dark toe-kick plinth (`0.08m` high) at the floor contact line so it sits with heavy industrial mass on the wet stage deck.
    - Side acoustic grille vents + subtle corner bumper brackets.
- **Crisp Glowing `RANDOM.JO` Front Signage:**
  - Dedicated plane flush on recessed front panel at `z = -0.785m`, centered at `y = 0.82m`, dimensions `3.05m W × 0.72m H`.
  - **High-Res CanvasTexture (`1024×256`):** Ultra-clean geometric bold futuristic sans-serif uppercase **`RANDOM.JO`** (tight architectural kerning, clean circular dot `.`, subtle crisp outer anti-aliased edge, rendered on pure transparent background).
  - Material: `MeshStandardMaterial` (or custom `ShaderMaterial`) with `emissive: #38F8FF`, `emissiveIntensity: 1.55` (calibrated so `UnrealBloomPass` threshold `0.82` adds a tight electric-cyan neon halo while keeping every letter razor-sharp with ZERO blown-out bloom mush).
- **Top Deck Gear & Wedge Monitors (`y = 1.55m`):**
  - Center DJ deck console riser (`2.2m × 0.08m × 0.55m`): **2 Pioneer CDJ-3000 silhouettes** (angled OLED screens + jog wheel rings with tiny crisp cyan/white micro-LED ticks) flanking a **DJM-A9 4-channel mixer** (tiny green/amber VU level LEDs + fader caps).
  - **Left & Right Angled Wedge Stage Monitors:** Positioned on top-left and top-right corners of the booth (`x = ±2.05m, y = 1.55m, z = -1.35m`), trapezoidal beveled matte-black enclosures (`0.78m W × 0.44m H × 0.50m D`) pitched inward `32°` toward the DJ (matching Target A's exact twin corner wedges!).
  - **Flanking Floor Beacons:** 2 compact matte-black stage laser/uplight pods on the wet deck at `x = ±3.05m, y = 0.0m, z = -1.2m` with subtle crimson/cyan optical lenses.
- **Anonymous Hooded DJ Silhouette (`y = 1.55m` to `2.55m` STRICTLY):**
  - Positioned dead-center behind the booth at `(0, 0, -2.05m)`.
  - **HARD CONSTRAINT:** Lowest vertex of the DJ group is at `y = 1.55m`. **ZERO pelvis, hip, thigh, or leg geometry exists anywhere in the scene graph.**
  - Authored sculpted dark-hoodie silhouette (`matte dark fabric`, `color: 0x090b0e`, `roughness: 0.92`, `metalness: 0.05` + subtle custom Fresnel rim sheen so the LED climax outlines her hood and shoulders in glowing gold/cyan!):
    - Draped chest & torso (`y = 1.55m–1.98m`), sloping hooded shoulders (`width ~0.58m`), layered cowl/hood folds (`LatheGeometry` + sculpted hood arch + deep shadowed inner face void at `y = 2.08m–2.55m` — completely anonymous pitch-black face interior!).
    - Bent upper arms & forearms reaching naturally forward onto the CDJs/mixer (`y = 1.62m–1.85m, z = -1.65m`), animated with subtle rhythmic head-nod and hand-on-deck mixing motion (`~128 BPM` idle groove).

### 3.4 Wet Mirror-Reflective Dark Stage Deck (`WetDeckFactory.ts`)
- **Stage Deck Footprint:** `34m W × 14.5m D` (`x ∈ [-17, +17]`, `z ∈ [-11.5, +3.0]`, top surface at `y = 0.0m`). Front vertical stage riser skirt drops from `y = 0.0m` to `-1.6m` at `z = +3.0m` with a crisp brushed-steel front lip bar catching cyan/gold crowd-side highlights.
- **Real-Time Wet Mirror Reflection:**
  - Base layer: Three.js `Reflector` (`three/examples/jsm/objects/Reflector.js`) at `y = 0.0m` (`textureWidth: 1024, textureHeight: 1024`, `color: 0x3b4858`, slight vertical normal perturbation or overlaid wet roughness coat).
  - **Wet Asphalt / Concert Deck Composite Overlay (`y = +0.004m`):** Transparent PBR/custom shader plane combining:
    - Procedural `1024×1024` wet concert deck texture (subtle interlocking stage-deck seams + multi-octave puddle roughness mask where glossy puddles are near-mirror `opacity: 0.18` letting the `Reflector` shine crisply through, and damp textured matte areas sit at `opacity: 0.58` dark wet charcoal `#070a0f`).
    - Subtle animated concentric **raindrop ripple rings** in the fragment shader perturbing specular glint!
  - Result: Crisp wet mirror reflections of the glowing cyan/gold LED wall, the dark DJ booth, the electric-cyan `RANDOM.JO` sign, and laser beams — looking unmistakably rain-slicked, NOT like a sterile flat chrome mirror.

### 3.5 Instanced Cheering Festival Crowd (`FestivalCrowdFactory.ts`)
- **Density:** **400+ varied multi-part silhouettes** across `z = +3.0m` to `+9.2m`, `x = -11.0m` to `+11.0m` (denser in lower foreground rows for lush festival depth).
- **Sightline-Safe Pit Contour (CRITICAL):**
  - Gentle raked festival pit floor rising from `y_pit = -1.05m` near the stage barricade (`z = +3.0m`) to `y_pit = -0.05m` at the rear (`z = +8.8m`).
  - **Center Sightline Corridor (`|x| < 3.4m`):** Crowd heights & raised arm angles are clamped strictly below the hero camera's sightline to the bottom of the `RANDOM.JO` logo (`y_head <= y_bot(z) + 0.105 * H(z)`, raised hands `<= y_bot(z) + 0.135 * H(z)`).
  - **Left & Right Wings (`|x| >= 3.4m`):** Taller cheering arms reach up to `y_bot(z) + 0.185 * H(z)`, framing the wet stage deck organically just like Target A.
- **Multi-Part Instanced Geometry (4 coordinated `InstancedMesh` layers):**
  1. Rounded torso & shoulders (varied scale, yaw, hoodie/jacket silhouettes).
  2. Heads (varied bobbing phase, tilt, slight hair/beanie silhouette variations).
  3. Left & Right raised cheering arms (35% both arms raised, 40% one arm raised, 25% shoulder-level; animated rhythmic bounce).
  4. **55 Glowing Held-Up Smartphone Screens:** Tiny vertical portrait rectangles (`0.085m × 0.155m`) held aloft at raised hand tips, instanced with varied warm/cool screen tints (`#E8F7FF`, `#FFE6B8`, `#7BF2FF`, `#FFD27D`) at `emissiveIntensity: 1.25` so they twinkle with subtle bloom!
- **Crowd Rim-Lighting:** Dark charcoal matte base (`#080a0e`) with a custom `onBeforeCompile` or `ShaderMaterial` top/back Fresnel rim light tinted electric cyan (`#38F8FF`) on the left, warm gold (`#FFB84D`) in center-right, and crisp white edge catch — making every head and raised hand pop cleanly against the dark stage!

### 3.6 3D Spillover Halo Ring, Volumetric Lasers, Haze & 3D Rain (`AtmosphereFxFactory.ts`)
- **Signature 3D Cyan-Gold Halo Ring (Breaking Out of the LED Screen!):**
  - Positioned in 3D space IN FRONT of the curved LED wall at `(0, 6.15, -7.8m)`, facing the audience, radius `R = 5.95m` (top rises to `y = 12.1m` + outer plasma aura to `12.75m`, piercing above the LED wall and kissing the overhead truss!).
  - Built from 2 layered additive custom-shader ring meshes (`RingGeometry` / flattened torus billboard planes, `depthWrite: false`, `AdditiveBlending`):
    - **Inner Crisp Plasma Core** (`tube thickness ~0.16m`) + **Outer Soft Volumetric Aura** (`thickness ~1.1m`).
    - **Angular Color Split Shader:** Left semicircle (`cos(angle) < 0`) glows intense **electric cyan (`#28F8FF`)**, right semicircle (`cos(angle) > 0`) glows **molten gold (`#FFC857`)**, with smooth organic turbulent FBM plasma noise shimmering along the circumference (`uTime`) and slightly brighter energy knots near the 3 o'clock & 9 o'clock equator!
- **Volumetric Diagonal Laser Beams:**
  - **10 razor-sharp volumetric beam cones/ribbons** (`CylinderGeometry(0.015, 0.22, length, 12, 1, true)`) with custom Fresnel edge-falloff + longitudinal fade + scrolling subtle haze-speckle GLSL shader (`AdditiveBlending`, `depthWrite: false`):
    - **6 Electric Cyan (`#26F7FF`) Beams:** Slicing diagonally from upper-left overhead truss (`x = -11m, -6m, -2m`) down across stage center/left + two low cross-stage beams from left deck emitter (`x = -3.2m, y = 0.2m`).
    - **4 Crimson-Red (`#FF1F3D`) Beams:** Slicing diagonally from upper-right overhead truss (`x = +10.5m, +13m`) and right deck emitter (`x = +3.2m, y = 0.2m`) across the right wing and stage floor — matching Target A's exact cyan-left / crimson-right asymmetric laser tension!
- **Volumetric Stage Haze Banks:**
  - 18 large soft-edged procedural cloud billboard planes billowing lazily along the left & right stage wings (`x = ±7.5m` to `±15.5m`, `y = 0.6m` to `5.8m`, `z = -8.5m` to `-1.5m`) + low deck mist hugging `y = 0.3m–1.8m`.
  - Soft radial FBM texture, low alpha (`0.08–0.18`), `depthWrite: false`, tinted pale cyan-blue (`#5CC8E8`) on left and warm mist (`#C8D4E0`) near the blinder towers.
- **Subtle 3D Rain Atmosphere:**
  - `1,400` GPU-animated slanted rain streaks (`InstancedBufferGeometry` thin quads `0.008m × 0.55m`, tilted `7.5°` right-to-left) distributed across `x ∈ [-16, +16]`, `y ∈ [0, 14]`, `z ∈ [-9, +9]`.
  - Vertex shader loops falling `y` continuously at `~14 m/s`; fragment shader applies soft tapered streak alpha (`0.14–0.30`) with brighter specular glints near the central LED glow and blinder pods.

---

## 4. Lighting, Tone Mapping & Post-Processing Pipeline (`RenderPipeline.ts`)
- **Scene Background & Fog:**
  - Background: deep midnight cinema void `#03050a`.
  - `THREE.FogExp2(0x04070e, 0.018)` — adds atmospheric scale without muddying the crisp LED wall or front booth.
- **Renderer Settings:**
  - `antialias: true`, `powerPreference: 'high-performance'`
  - `renderer.outputColorSpace = THREE.SRGBColorSpace`
  - `renderer.toneMapping = THREE.ACESFilmicToneMapping`
  - `renderer.toneMappingExposure = 1.05`
  - `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`
- **Post-Processing Chain (HDR `HalfFloatType` RenderTarget):**
  1. `RenderPass(scene, camera)`
  2. `UnrealBloomPass(resolution, strength = 0.55, radius = 0.45, threshold = 0.82)` — strictly selective bloom on `RANDOM.JO` cyan logo, 6 warm-white blinder pods, 3D cyan-gold halo ring, LED climax core, lasers, and crowd phones.
  3. **Cinema Grade `ShaderPass`:** Subtle lens vignette (`0.26`), whisper-fine animated film grain (`0.020`), subtle cool-shadow / warm-highlight filmic balance (NO muddy desaturation).
  4. `OutputPass()` (clean sRGB/ACES presentation).
- **Performance Budget (Desktop 1080p Target):**
  - Target: `60 FPS` steady, `< 90` draw calls, `< 180k` triangles.
  - Expose `window.__STAGE_ENGINE__` returning `{ ready, fps, drawCalls, triangles, setCameraPreset, toggleHud }` for automated QA verification.

---

## 5. Module Layout (`/stage-engine`)
```text
stage-engine/
├── index.html
├── package.json            (vite, typescript, three, @types/three)
├── tsconfig.json
└── src/
    ├── main.ts
    ├── scene/StageConstants.ts
    ├── assets/MaterialLibrary.ts
    ├── assets/ProceduralTextures.ts
    ├── assets/modelFactories/
    │   ├── CurvedLedWallFactory.ts
    │   ├── TrussRigFactory.ts
    │   ├── DjBoothFactory.ts
    │   ├── WetDeckFactory.ts
    │   ├── FestivalCrowdFactory.ts
    │   └── AtmosphereFxFactory.ts
    ├── systems/LightingRig.ts
    ├── systems/RenderPipeline.ts
    └── ui/StageHud.ts
```

---

## 6. Gate 1 Sign-Off Checklist (Director -> Builder -> QC Critic)
- [ ] Hero shot (`?clean=1` at `1920×1080`) matches Target A silhouette: curved LED wall with EP.07 climax, visible overhead diagonal box-truss, 3×2 warm-white blinder pods on L/R towers, J-curved hanging line arrays.
- [ ] `RANDOM.JO` DJ booth is 100% solid opaque matte-black gunmetal with beveled trim, angled corner wedge monitors, CDJ/mixer top deck, and razor-sharp glowing cyan `RANDOM.JO` logo.
- [ ] Anonymous hooded DJ silhouette strictly `y = 1.55m–2.55m` behind booth; **ZERO legs visible from hero or orbit angles**.
- [ ] Wet stage deck clearly reflects LED wall cyan/gold glow, dark booth, and cyan logo with rain-slicked roughness breakup.
- [ ] 3D Cyan-Gold Halo Ring floats visibly in front of the LED wall and rises above its top edge into the overhead truss.
- [ ] 400+ rim-lit cheering crowd + 50+ glowing phones frame bottom without blocking `RANDOM.JO` logo.
- [ ] Crisp cyan & crimson volumetric lasers, billowing side haze, subtle 3D slanted rain, and clean selective ACESFilmic bloom (`60 FPS`, zero console errors).
