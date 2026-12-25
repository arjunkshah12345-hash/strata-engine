# Strata Valley performance (Round 47)

Headless Chrome on Apple Silicon, Metal ANGLE (`--use-angle=metal --ignore-gpu-blocklist`), viewport **1920×1080**, `npm run build` + `vite preview`, template `#template=valley`, third-person **Play**, `lockQuality()` so adaptive quality does not downshift mid-sample.

Measure with `node e2e/bench-valley-perf.mjs` (same path as CI smoke uses for Chrome).

## Preset map

| Label | Footer render preset | World Settings shadow |
|-------|----------------------|------------------------|
| Low | Low (0) | Off (0) |
| Medium | High (1) | Medium (2) |
| High | High (1) | High (3) |
| Epic | Epic (2) | High (3) |

## Before (pre–Round 47)

Measured **2025-12-25** before instancing/batching and play-path render optimizations landed.

| Preset | FPS (median) | Draw calls | Triangles | Instance transforms | Textures | Programs |
|--------|--------------|------------|-----------|---------------------|----------|----------|
| Low | 3 | 98 | 286,538 | 182 | — | — |
| Medium | 3 | 223 | 596,125 | 182 | — | — |
| High | 2 | 223 | 596,125 | 182 | — | — |
| Epic | 2 | 361 | 1,189,828 | 182 | — | — |

## After (Round 47)

Same machine and runner; **2025-12-25** after pier/tree/rock/grass batching, shared procedural foliage materials, sculpted-rock LOD, and a lighter HDR play render path.

| Preset | FPS (median) | Draw calls | Triangles | Instance transforms | Textures | Programs | Frame ms |
|--------|--------------|------------|-----------|---------------------|----------|----------|----------|
| Low | 181 | 66 | 292,774 | 250 | 66 | 148 | ~4 |
| Medium | 83 | 75 | 315,758 | 250 | 73 | 146 | ~33 |
| High | 84 | 141 | 608,532 | 250 | 75 | 142 | ~16 |
| Epic | **74** | **141** | 616,082 | **250** | 75 | 158 | ~25 |

Epic play on this machine is **above the 60 FPS** target at 1080p with Metal ANGLE headless.

## What changed (engine)

- **Static batching:** pier planks/piles/rails (wood `Platform` actors) batch by tint + PBR map; procedural **flowers** use the foliage batch key; tree/bush **bark + leaf** tints use shared materials + `InstancedMesh` vertex colors instead of per-actor material clones.
- **Draw calls:** Epic play draw calls **361 → 141**; instance transform count **182 → 250** (more props instanced, fewer separate draws).
- **LOD:** valley **sculpted rocks** get distance impostors again (still full meshes up close).
- **Play HDR path:** Epic + IBL play skips the full post stack (HDR clamp, bloom, god rays, grade) and renders the scene directly; editor orbit, hero wide shots, and Simulate are unchanged.
- **Epic play DPR:** cap **1.0×** during HDR play (was up to 1.5×) to hold sharpness without supersampling in motion.

Raw JSON: `e2e/valley-perf-before.json`, `e2e/valley-perf-after.json`.