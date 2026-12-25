---
name: code-refactor-perf
description: Reusable modular code refactoring, bundle/load-speed optimization, and 3-Agent QA verification workflow (must score >= 9.0/10 across Code Quality, Load & Runtime Performance, and Maintainability before completion). Trigger whenever the user says "code refactor" or requests codebase cleanup, modularization, or speed optimization.
---

# Code Refactor & Performance Upgrade Playbook

Follow this exact end-to-end workflow whenever the user says **"code refactor"** (or asks to clean up, reorganize, or speed up the codebase before adding new features).

---

## Phase 1 — Baseline Audit (Before Touching Code)

1. **Inventory file sizes & responsibilities** across `src/` (`wc -l`, directory scan):
   - Flag any file `> 450` lines or mixing unrelated concerns (e.g., DOM rendering + state sync + persistence + 3D logic in one file).
   - Flag duplicated helpers (e.g., Three.js disposal, DOM escaping/toasts, GLTF loading, URL parsing, palette definitions).
2. **Measure production bundle & CSS baseline**:
   - Inspect Vite `dist/assets/` chunk sizes, main entry JS size, initial CSS payload, and `vite.config.ts` `manualChunks`.
   - Identify heavy modules eagerly imported on initial `/stage` boot (e.g., Admin Studio UI, Firebase SDK, optional 3D mini-worlds, HDR/RGBE loaders, recording encoders, heavy audio worklets).
3. **Check runtime hot-loop performance**:
   - Inspect `requestAnimationFrame` loops (`Engine.ts`, audio analyzers, canvas overlays, shaders) for per-frame heap allocations, redundant DOM writes, hidden-tab/hidden-canvas GPU waste, or `backdrop-filter` over WebGL.
   - Check resource lifecycle: ensure swapped textures, geometries, materials, `ObjectURL`s, and `ResizeObserver`s are properly disposed.

---

## Phase 2 — Structural Refactor & Folder Organization

Organize files cleanly by domain responsibility so every module has **one clear job** and stays readable (`~80–350` lines per file):

- `src/core/` — Engine lifecycle, camera rig, audio engine, boot params, geometry optimizer, sync bus
- `src/stage/` — Core stage subsystems, with multi-concern subsystems grouped into subfolders (e.g., `src/stage/led/{ledGeometry.ts, ledPalettes.ts, ledScreenShader.ts}`)
- `src/entities/` — 3D characters, crowd LOD, hero fans, custom GLB swap slots
- `src/worlds/` — Optional offscreen 3D mini-worlds (strictly lazy-loaded via dynamic `import()`)
- `src/ui/` — Minimal live Stage HUD & overlays, with complex workspaces cleanly modularized in subfolders (e.g., `src/ui/admin/{AdminStudio.ts, adminChrome.ts, assetActions.ts, sectionBindings.ts, constants.ts, types.ts, views/*View.ts}`)
- `src/services/` — Firebase auth/store, IndexedDB Asset Vault, external asset loaders (lazy-loaded when not needed on initial `/stage` boot)
- `src/utils/` — Shared pure utilities (`threeDispose.ts`, `domUtils.ts`, `gltfLoader.ts`, etc.)
- `src/types/` — Shared TypeScript interfaces & strict unions (zero `any` leakage)

**Extraction Rules:**
- Extract repeated logic into `src/utils/` — never copy-paste disposal, DOM escaping, or loader boilerplate across files.
- Keep public module interfaces backwards-compatible so callers remain minimal and decoupled.
- Keep zero circular imports between sibling modules.

---

## Phase 3 — Load Speed & Runtime Performance Upgrades

Apply every applicable optimization:

1. **True Lazy Loading (Dynamic `import()`)**:
   - Never eagerly import Admin Studio, Firebase SDK, optional offscreen 3D worlds, or rare asset loaders (`RGBELoader`, recorders, etc.) on the initial `/stage` entry path.
   - Split Admin-only CSS so `/stage` loads only lightweight stage HUD CSS on boot.
2. **Vite Chunk Hygiene (`vite.config.ts`)**:
   - Maintain clean `manualChunks` separation (`three-core`, `three-addons`, `firebase`, app entry, lazy feature chunks) with zero chunk-size regressions or build warnings.
3. **Zero-Waste Rendering & Hot Loops**:
   - Gate GPU render frames when the viewport/tab is hidden or inactive.
   - Pre-allocate `Float32Array` / `THREE.Vector3` / `THREE.Color` scratch buffers outside `requestAnimationFrame` loops — zero per-frame garbage collection churn.
   - Never use `backdrop-filter` over the active WebGL canvas.
   - Always dispose replaced `THREE.BufferGeometry`, `THREE.Material`, `THREE.Texture`, and `URL.createObjectURL` handles.

---

## Phase 4 — 3-Agent QA Verification Loop (Mandatory >= 9.0 / 10 Gate)

After refactoring, run **three independent specialist audits** (and iterate until **all three score >= 9.0 / 10**):

1. **Agent 1 — Code Architecture & Readability Reviewer**
   - Checks module cohesion, folder organization, file length discipline, TypeScript strictness, zero duplicated helpers, and clean separation of concerns.
2. **Agent 2 — Load Speed & Runtime Performance Reviewer**
   - Verifies production bundle chunk breakdown (before vs. after), confirms heavy modules are dynamically code-split, verifies zero hot-loop allocations, GPU idle gating, and proper WebGL/URL memory disposal.
3. **Agent 3 — Functional Regression & Build Integrity Reviewer**
   - Runs full TypeScript typecheck, linter, and production build (`compile_applet` + `lint_applet` / `npm run typecheck && npm run build`) with **0 errors and 0 warnings**, and verifies all routes (`/stage`, `/admin`, `?clean=1`), BroadcastChannel sync, keyboard shortcuts, and asset loading paths remain intact.

### Iteration Rule
- If **any** of the 3 agents scores `< 9.0 / 10`, fix every flagged item and re-run the failing audit + build check until all 3 scores are **>= 9.0 / 10**.
- Present a crisp summary of the before/after improvements and final 3-agent scores once verified.
