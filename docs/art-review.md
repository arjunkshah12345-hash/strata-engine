# Art direction QA — Round 23 (pass 2)

Screens compared against internal captures in [`docs/shots/round23/`](shots/round23/) (Epic + Low, all templates) and reference stills from polished stylised indies (**Sable**, **Tunic**, **A Short Hike**): cohesive limited palettes, soft ambient fill, readable silhouettes, painterly skies, gentle atmospheric perspective, and materials that feel hand-authored rather than stock PBR.

## Reference bar (what those games do consistently)

| Cue | Sable / Tunic / A Short Hike | Strata Round 23 (before fixes) |
|-----|------------------------------|--------------------------------|
| Color | Curated ramps, warm shadows | Per-asset tints; valley stronger than primitives |
| Light wrap | Strong sky/ground fill, soft terminator | Sun + hemi; arena walls fell to near-black |
| Silhouette | Ink, rim, or bold shape language | Editor selection outline only; play has none |
| Atmosphere | Layered fog / aerial perspective | Height fog present; backdrop cliffs still crisp |
| Water | Stylised foam, readable banks | Planar water good; **radial foam ring** read as a halo |
| Characters | Matte, illustrative surfaces | Knight **metallic** under sunset |
| Low spec | Simplified but same art direction | Play Low **replaced terrain with flat bench green** |
| Props | Unified surface language | Kenney atlas + PBR cliffs coexist |
| UI | Diegetic or heavily stylised | Functional HUD (acceptable for editor) |
| Night scenes | Lifted shadows, colored moonlight | FPS arena crushed blacks without grade |

## Ten biggest visual gaps (ranked)

1. **Play Low discarded flagship terrain shading** — `benchGround` flat material replaced splat PBR during play, so Low looked like a different game (grey/purple cliff proxies, no grass/water story on terrain).
2. **Water radial foam read as a white halo** around the island instead of shoreline breakup (Tunic-style bands).
3. **Third-person pawn read chrome** — high metalness on the Quaternius knight fought the warm valley grade (*A Short Hike* keeps characters matte).
4. **Primitive templates lacked color-grade cohesion** — arena/platformer shipped with default grading off while valley used vignette + saturation; night arena walls clipped to black.
5. **Ambient fill too weak at dusk** — hemisphere ground bounce left enclosed templates (arena) and platform undersides starved compared to reference fill light.
6. **No in-play edge/silhouette treatment** — unlike Sable’s ink or Tunic’s readable shapes, distant trees/ruins mash together in mid-field.
7. **Kenney atlas vs triplanar stone** — nature props still read “texture sheet” next to PBR cliffs; palette not fully harmonised.
8. **Backdrop mountains** — saturated silhouettes without enough aerial fade; references stack desaturated layers.
9. **Low quality loses bloom/SMAA/shadow softness** — acceptable for perf, but stepping Epic→Low is harsher than reference titles’ “quality” modes.
10. **HUD / editor chrome** — always-on UI breaks marketing-frame composition for `public/shots/valley.jpg` (mitigated in capture script, not in live play).

## Top five fixes shipped this round

| # | Gap | Change |
|---|-----|--------|
| 1 | Low play terrain | Keep `look.terrain` during play; `benchGround` only for stress **bench** orbit |
| 2 | Water halo | Soften and narrow procedural radial foam in `look.ts` water shader |
| 3 | Pawn metal | Cap metalness / lift roughness on knight materials in `pawn.ts` |
| 4 | Template grade | Enable subtle grade + vignette on **arena** and **platformer** defaults; allow grade pass on Low when enabled |
| 5 | Fill light + primitives | Stronger hemisphere bounce in `apply()`; primitive `paint()` materials use env response + slightly less harsh metal on emissive props |

## Evidence

- Before valley hero: [`docs/shots/before-valley-round23.jpg`](shots/before-valley-round23.jpg)
- After valley hero: [`docs/shots/after-valley-round23.jpg`](shots/after-valley-round23.jpg)
- Template matrix: [`docs/shots/round23/`](shots/round23/)

## Still open (not fixed this round)

- In-play silhouette/outline pass; unified Kenney palette remapping; backdrop LOD color fade; stylised night key lights for arena; deeper water refraction art pass; marketing HUD hide in play; SSao/bloom-preserving Low preset.