# Strata Valley performance (Round 50)

Headless Chrome on Apple Silicon, Metal ANGLE (`--use-angle=metal --ignore-gpu-blocklist`), viewport **1920×1080**, `npm run build` + `vite preview`, template `#template=valley`, third-person **Play**, `lockQuality()` so adaptive quality does not downshift mid-sample.

Measure with `node e2e/bench-valley-perf.mjs` (same path as CI smoke uses for Chrome).

## Preset map

| Label | Footer render preset | World Settings shadow |
|-------|----------------------|------------------------|
| Low | Low (0) | Off (0) |
| Medium | High (1) | Medium (2) |
| High | High (1) | High (3) |
| Epic | Epic (2) | High (3) |

## Round 50 play FPS (2025-12-25, golden-hour lighting pass)

Marketing stills use heavier post (grade, SMAA, PCSS sun at 2048) during **Simulate** capture only; numbers below are **Play** mode (unchanged fast HDR path when moving).

| Preset | FPS (median) | Draw calls | Triangles | Instance transforms | Textures | Programs | Frame ms |
|--------|--------------|------------|-----------|---------------------|----------|----------|----------|
| Low | 181 | 66 | 292,774 | 271 | 66 | 148 | ~4 |
| Medium | 83 | 75 | 315,758 | 271 | 73 | 146 | ~33 |
| High | 84 | 141 | 608,532 | 271 | 75 | 142 | ~16 |
| Epic | **67** | **125** | 354,614 | **271** | 75 | 177 | ~36 |

Epic play stays **above the 45 FPS** marketing still target on this machine; median **67 FPS** at 1080p. Occasional headless dips (~27 FPS min) show up in the bench tail—use Epic in-editor if a frame stutters during capture.

## What changed (Round 50)

- **Golden-hour sun:** time ~17.3, warm directional + cool hemi, height-fog scatter tied to `strataSunDirection`, water tint / glint / reflection clear colors synced via `look.sync(..., goldenHour)`.
- **Marketing stills:** `valleyStillCapture` overrides simulate/play HDR fast-path; valley HDR equirect kept on `World.hdrEquirect` for backdrop; Epic shadows widened (PCSS radius ~2.15, 2048 map) for pier/trees/pawn; ACES grade + vignette on capture only.
- **Backdrop mountains:** warmer aerial tints (v50) so distant ranges read lit at sunset, not flat gray.

## History (Round 47)

Before/after instancing and play-path optimizations (Epic play draw calls **361 → 141**). Raw JSON: `e2e/valley-perf-before.json`, `e2e/valley-perf-after.json`, `e2e/valley-perf-round50.json`.