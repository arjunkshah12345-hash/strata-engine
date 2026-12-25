# Strata Engine

**The open-source game engine that opens in a tab.** Strata is an MIT-licensed 3D level editor and game runtime built on three.js. Build a world, give it rules, press Play, and share it as a link.

**[Website](https://arjunkshah12345-hash.github.io/strata-engine/) · [Open the editor](https://arjunkshah12345-hash.github.io/strata-engine/editor/) · [Play Strata Valley](https://arjunkshah12345-hash.github.io/strata-engine/editor/#play&template=valley)**

![Strata Valley flagship demo](public/shots/valley.jpg)

## Features

- **Editor**: outliner with search, visibility, and parent/child hierarchy (drag a row onto another actor; transforms are local and inherited), multi-select (Shift/Ctrl click and box select), group move/rotate/scale, multi-edit in the inspector, copy/paste (Ctrl+C/V), world/local gizmo (X), camera bookmarks (Ctrl+1–9 save, 1–9 recall), move/rotate/scale gizmos (Q / W / E / R), grid snapping, 100-step undo/redo (Ctrl+Z, Ctrl+Y), duplicate (Ctrl+D), frame selection (F), Delete, selection outlines, a prefab browser, and a content browser for saved prefabs plus models, textures, and audio already in the scene.
- **Play-in-editor**: first-person or third-person movement from a Player Start, mouse look with pointer lock, jumping, gravity, collision, running, and moving platforms. In first person, click to hitscan actors marked Target and to shove dynamic bodies. There is no weapon model or ammo.
- **Behaviors**: tick `Spin`, `Bob`, `Collectible`, `JumpPad`, `Hazard`, or `Target` on any actor. Strata keeps score, times the run, and shows a finish banner when every collectible and target is cleared.
- **Scripts**: each actor can store a JavaScript snippet with `onStart()` and `onUpdate(dt)`. Edit it in the inspector. Play runs it through `new Function` with the live transform, `keys.down("w")`, `time` in seconds, and `vars.get` / `vars.set` for the level's game variables (`vars.Score` works too).
- **Game variables and HUD**: each level stores up to 32 number, bool, or string variables. World Settings edits them, and a screen overlay can show text, an image, or a progress bar anchored to a corner and bound to a variable. The overlay is visible in Play and in exported HTML. A project holds up to 12 levels. World Settings adds, copies, opens, and deletes them, and a blueprint Load Level node switches by name.
- **Blueprints**: each actor can also store a node graph. Events are On Start, On Tick, On Key Pressed, On Collision, and On Player Caught. Actions are Move, Rotate, Set Position, Apply Impulse, Play Sound, Spawn Actor, Destroy, Print, Set Number, Set Bool, Set String, and Load Level. Math nodes are Add, Multiply, Branch, Compare, Get Time, Random, Get Number, Get Bool, and Get String. The graph is saved in the scene and runs in Play and in standalone HTML, next to the JavaScript script. It is not Unreal's Blueprint virtual machine.
- **Enemies**: an Enemy patrols Waypoint actors (or a list you pick) and chases the player inside a sight radius. Movement uses a grid A* path around solid obstacles. Reaching the player fires On Player Caught. Waypoints are hidden while playing.
- **Terrain**: raise, lower, smooth or flatten the island. Each stroke is one undo step, and actors can be placed on the surface.
- **Physics**: Rapier bodies with static, dynamic and no-collision modes, plus mass, friction and bounce. Simulate with an orbit camera, step one frame, or keep the resulting transforms.
- **Models**: drop in a self-contained GLB (up to 8 MiB), choose an animation clip and play it in the scene.
- **Standalone HTML**: export one HTML file with the runtime and the scene inlined. It plays without the editor or a server. Models and audio are embedded, so the file can be large. It is not a desktop or console build. Share links still stop at 750,000 compressed bytes.
- **Rendering**: physical sky with time of day and an optional day/night cycle, stars, height fog with sun scattering, ACES tone mapping, contact-hardening soft shadows, SMAA, and bloom. Terrain is a splat of grass, slope rock, and sand (by shore and by height). Grass is instanced, sways, and fades with distance. Water has planar reflection, refraction, and shoreline foam. Low quality skips SMAA, shadow maps, and the extra water passes.
- **Adaptive quality**: Epic/High/Low presets. Strata detects software GPUs and lowers quality on its own when the frame rate drops.
- **Performance (Round 13)**: Stress Grid template (`#template=stress`) places **2000** static props. Repeated static meshes are **instanced** automatically, primitives and imported models get **distance LOD**, and actors outside the view frustum are skipped before the render pass. **Simulate** (orbit, no player) can step Rapier on a **Web Worker** instead of blocking the main thread.
- **Scenes are links**: the scene is deflated into the URL fragment. Share an editable link or a play-only link (`#play&scene=…`) that works in an iframe. Plain JSON export/import too.
- **Templates**: Empty, First Person Shooter arena, Third Person platformer, and Physics playground are new projects and each plays. **Strata Valley** is the flagship sample (third person, HUD, enemy, particles, blueprints). Beacon Island, Sky Course, and Physics Lab remain as samples.
- **18 primitive prefabs** plus **11 CC0 mesh prefabs** (Kenney, Quaternius, Poly Haven — see `public/assets/CREDITS.md`) in the asset browser, including lights, Player Start, Enemy, Waypoint, and a particle emitter. Third-person play uses the CC0 Quaternius Adventurer pawn (`public/assets/character/pawn.glb`) with blended idle / walk / run. Imported models are a separate kind and show up in the content browser.

## Run it

```sh
npm install
npm run dev      # site at http://localhost:5173/, editor at /editor/
npm run build    # type-check and build both into dist/
npm run test:e2e # Chrome smoke tests against vite preview; requires the build
```

`test:e2e` launches `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` headless with `--use-angle=metal` and `--ignore-gpu-blocklist`. It checks that every template (including **Strata Valley**) enters Play with no console errors, the stress grid holds **≥30 FPS on Low** with static instancing active, blueprint Print, share link round-trip, exported HTML boot, undo/redo, clearing the FPS arena, the Sky Course jump pad, terrain sculpt, GLB and audio import, enemy patrol and chase on `data-enemy`, sky cycle on `data-env`, touch move pads, editor chrome, and landing copy. While a level is playing, the view stores the eye position and look angles on `data-play` so those checks can read them. `playwright-core` is listed as a devDependency; the runner still falls back to `PLAYWRIGHT_CORE` when `node_modules` is missing.

## Physics Lab and authoring

Open `/editor/#template=laboratory` and press **Simulate**. Orbit the camera as the balls hit the stack. Pause, advance one 1/60-second step, or press R to reset. **Stop** discards simulation changes. **Keep transforms** copies dynamic poses back as one undoable edit, skipping bodies below −10 m.

- **Physics:** Set an actor to Static, Dynamic or No collision. Dynamic bodies have mass (kg), friction and bounce; gravity replaces Spin and Bob. Rapier uses a capsule for the player, a triangle mesh for terrain, and primitive collision proxies for actors, including boxes for imported models. Animated limbs do not drive colliders.
- **Terrain:** Press T and drag to raise, lower, smooth or flatten the island. Flatten samples the starting height. Each stroke is undoable. Existing actors stay put; use End to ground a selection. Drag prefabs from the asset browser to place them on surfaces.
- **Models, textures, and audio:** Drop a self-contained GLB 2.0 file (up to 8 MiB) into the viewport or use Import GLB. Select a clip in the inspector for Play or Simulate. Textures and audio uploaded onto an actor, or imported from the content browser, are stored in the scene. Drag a content card into the viewport: a model places a copy, and a texture or sound applies to the actor under the cursor or spawns a new actor on the ground. Export JSON for larger scenes; embedded assets count toward the 24 MiB scene limit. Browser storage quotas can be smaller. Share links are limited to 750,000 compressed bytes.

## Editor shortcuts

| Key | Action |
|-----|--------|
| Q / W / E / R | Select / Move / Rotate / Scale |
| X | Toggle world and local gizmo |
| Drag in the view | Box select (Q), or Shift-drag in the other tools |
| Shift or Ctrl/⌘ click | Add or toggle actors in the selection |
| Ctrl/⌘+C / Ctrl/⌘+V | Copy / paste the selection, including children |
| Ctrl/⌘+1–9 / 1–9 | Save / recall a camera bookmark |
| G | Grid snapping (0.5 m, 15°, 0.25×) |
| T / End | Toggle terrain sculpting / place selection on terrain |
| F or double-click | Frame selection |
| P | Play / stop |
| Tab | Maximise viewport |
| Esc | Deselect (shows World Settings) |
| Ctrl/⌘ + S, Z, Y or Shift+Z, D | Save, undo, redo, duplicate |
| Delete or Backspace | Delete the selected actor |

In Play mode: WASD or arrows to move, Space to jump, Shift to run, mouse to look, click to shoot when the scene has targets or dynamic bodies and the pawn is first person, R to restart, Esc to stop.

## Templates

Open one from **New project** in the editor, or use a link:

| Template | Link | What Play does |
|----------|------|----------------|
| Empty | `#template=empty` | First-person walk from a Player Start. Nothing else is placed. |
| First Person Shooter arena | `#template=arena` | Click to clear six targets. One target spins from an On Tick blueprint. |
| Third Person platformer | `#template=platformer` | Third-person jumps, coins, a jump pad, a moving platform, and a hazard. |
| Physics playground | `#template=playground` | Dynamic crates and spheres. Walk into them or click to shove them. One sphere gets an On Start impulse from a blueprint. |
| Strata Valley (showcase) | `#template=valley` | Third-person walkthrough across a sculpted valley: river, wooden bridge, ruin crypt, forest and cliffs, 8 relics, firefly and dust particles, a bridge guard (patrol + chase), HUD widgets, and blueprint graphs (shrine message, guard catch, spinning relic). |
| Beacon Island, Sky Course, Physics Lab | `#template=beacon`, `#template=course`, `#template=laboratory` | Earlier samples. Sky Course is first person. Physics Lab can be walked or simulated. |
| Stress grid (2000) | `#template=stress` | Editor orbit benchmark. Does not enter Play in CI. |

### Measured stress FPS (MacBook, headless Chrome, Metal ANGLE, 1440×900)

These numbers come from the same environment as `npm run test:e2e` on the machine that last updated Round 13. Your GPU will differ; the e2e gate is **≥30 FPS on Low only**.

| Quality preset | Approx. FPS (stress grid, orbit) | Typical frame cost (same run) |
|----------------|----------------------------------|-------------------------------|
| Low | 60 (vsync-limited in headless Chrome) | ~16.7 ms · ~30 draws · ~226k tris |
| Epic | 60 (vsync-limited on Apple M-series + Metal ANGLE) | ~16.6 ms · ~114 draws · ~800k tris |

On the machine that recorded Round 13, headless Chrome capped the stress scene at 60 FPS for both presets after static instancing (~2000 instance transforms, ~1500+ reported on `#view[data-perf-inst]`). Epic still costs more per frame (draws and triangles); weaker GPUs should use Low — `test:e2e` enforces **≥30 FPS on Low**.

## Layout

| Path | What |
|------|------|
| `src/engine/runtime.ts` | World, sky, post-processing, prefab models, templates, behaviors, scripts and player physics |
| `src/engine/editor.ts` | Editor UI, tools, undo, persistence, share links, play mode, script inspector and HTML export |
| `src/engine/scripting.ts` | Per-actor `onStart` / `onUpdate` sandbox |
| `src/engine/blueprint/` | Node graph, interpreter, and canvas editor |
| `src/engine/variables.ts`, `src/engine/hud.ts`, `src/engine/levels.ts`, `src/engine/ai.ts` | Game variables, HUD widgets, multi-level projects, and enemy pathfinding |
| `src/engine/export-html.ts` | Standalone HTML download |
| `src/engine/physics.ts` | Rapier simulation, body proxies and player capsule |
| `src/engine/terrain.ts`, `src/engine/brush.ts` | Sculptable terrain mesh, surface sampling and brush controls |
| `src/engine/look.ts` | Splat terrain, instanced grass, reflective water, height fog, and contact-hardening shadows |
| `src/engine/models.ts` | GLB loading, animation and resource management |
| `src/engine/style.css` | Editor theme |
| `editor/index.html` | Editor entry |
| `src/site/` | Landing page (React, Tailwind v4) |
| `src/components/` | UI from [asciicn](https://asciicn.dev), [dithercn](https://dithercn.dev) and [gradients.sh](https://gradients.sh), installed with the shadcn CLI |

The landing page also uses [dither-kit](https://www.npmjs.com/package/dither-kit).

### Adding a prefab

1. Add the name to `kinds` in `runtime.ts`, a default colour to `colors`, and optional default behaviors to `defaults`.
2. Add a `case` to `model()` that builds it from `mesh()` calls.
3. Add a lucide icon name to `symbols` in `editor.ts`.

It then appears in the asset browser with a rendered thumbnail.

## Scene format

```jsonc
{
  "version": 2,
  "name": "Sky Course",
  "settings": { "time": 17.4, "cycle": false, "fog": 0.0085, "bloom": 0.8, "exposure": 1 },
  "actors": [
    { "id": "a1", "parent": "a0", "kind": "Coin", "name": "Coin 04", "color": "#ffc83d", "position": [0, 1.6, 9.5],
      "rotation": [0, 0, 0], "scale": [1, 1, 1], "visible": true, "behaviors": ["Collectible", "Spin"] }
  ]
}
```

Version 0.1 files (a bare actor array) still import. An actor may include `"id"` and `"parent"` (another actor id). `position`, `rotation`, and `scale` are then local to that parent, and the child follows it in the editor and in Play. A scene may include `"prefabs"`: reusable actor groups saved from the content browser, and `"bookmarks"`: nine camera slots. An actor may include `"script"`: up to 8000 characters. Define `onStart()` and `onUpdate(dt)`. `position`, `rotation` (radians) and `scale` are the live transform, `keys.down("w")` reads the keyboard, `time` is seconds since play started, and `vars` reads and writes the level's game variables. An actor may also include `"blueprint"`: `{ "nodes": [], "wires": [] }` with up to 80 nodes and 120 wires. That graph runs in Play and in an exported HTML file, next to the script. `"behaviors"` may include `Target`. In first person, a click clears it. Collectibles are still picked up by touch. Clearing every collectible and target finishes the level. A scene may include `"variables"` and `"hud"` for the open level, plus `"levelId"`, `"levelName"`, and `"levels"` for the other levels in the project (up to 12). An Enemy actor may include `"sight"`, `"speed"`, `"catchRadius"`, and `"patrol"` (waypoint actor ids). Single-level files omit `"levels"` and stay version 2.

## Roadmap

- Touch controls and a layout that works on a phone. Play still needs a pointer and a keyboard.
- More than one sculpted island in a scene.
- Shared editing for two people in one level.
- A prefab library that survives a scene change. Saved prefabs currently live in the scene file, next to its models, textures, and audio.
- Weapon attachments and ammo. The arena template is six hitscan targets, not a shooter kit. Enemy patrol and chase is a grid path, not a full AI controller.
- Nanite-class geometry, Lumen-class GI, skeletal animation beyond a single GLB clip, networking, packaged console builds, or an asset marketplace. Strata Valley is a curated browser demo, not a shipping game.
- `test:e2e` now covers play entry for every template (including Valley), Print, share/HTML, undo, arena targets, Sky Course pad, terrain sculpt, GLB/audio import, enemy patrol/chase, sky cycle, touch, editor chrome, stress FPS, and landing copy — still not a full QA matrix for every blueprint node or HUD layout.

## Deploy

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/pages.yml`.

## Third-party code

`src/components/` and `src/lib/{ascii,dither,gradient-engine}` are vendored from [asciicn](https://github.com/opencoredev/asciicn) (MIT), [dithercn](https://github.com/opencoredev/dithercn) (MIT) and the free [gradients.sh](https://gradients.sh/license) components (MIT) through the shadcn CLI. The engine is built on [three.js](https://threejs.org) (MIT). Grass, rock, and sand albedo are painted in the browser by `src/engine/look.ts` (procedural stand-ins, not downloaded texture files).

Bundled CC0 glTF/GLB environment art and the third-person pawn live in `public/assets/` (~21 MiB). Sources and licenses: [public/assets/CREDITS.md](public/assets/CREDITS.md).

## License

MIT. See [LICENSE](LICENSE).
