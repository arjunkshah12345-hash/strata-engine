# Strata Engine

**The open-source game engine that opens in a tab.** Strata is an MIT-licensed 3D level editor and game runtime built on three.js. Build a world, give it rules, press Play, and share it as a link.

**[Website](https://arjunkshah12345-hash.github.io/strata-engine/) · [Open the editor](https://arjunkshah12345-hash.github.io/strata-engine/editor/) · [Play the Sky Course](https://arjunkshah12345-hash.github.io/strata-engine/editor/#play&template=course)**

![The Sky Course in the Strata editor](public/shots/course.jpg)

## Features

- **Editor**: outliner with search and visibility, inspector, move/rotate/scale gizmos, grid snapping, 100-step undo/redo, duplicate, frame selection, selection outlines and an asset browser with live-rendered prefabs.
- **Play-in-editor**: first-person movement, mouse look with pointer lock, jumping, gravity, collision, running and moving platforms.
- **Behaviors**: tick `Spin`, `Bob`, `Collectible`, `JumpPad` or `Hazard` on any actor. Strata keeps score, times the run and shows a finish banner.
- **Rendering**: physical sky with time of day and an optional day/night cycle, stars, fog, ACES tone mapping, soft shadows, animated water, bloom and MSAA.
- **Adaptive quality**: Epic/High/Low presets. Strata detects software GPUs and lowers quality on its own when the frame rate drops.
- **Scenes are links**: the scene is deflated into the URL fragment. Share an editable link or a play-only link (`#play&scene=…`) that works in an iframe. Plain JSON export/import too.
- **Templates**: Beacon Island, Sky Course (a platforming course) and an empty island.
- **11 prefabs**: Tower, Pine, Boulder, Crate, Platform, Sphere, Lamp, Spawn, Coin, Pad, Column.

## Run it

```sh
npm install
npm run dev     # site at http://localhost:5173/, editor at /editor/
npm run build   # type-check and build both into dist/
```

## Editor shortcuts

| Key | Action |
|-----|--------|
| Q / W / E / R | Select / Move / Rotate / Scale |
| G | Grid snapping (0.5 m, 15°, 0.25×) |
| F or double-click | Frame selection |
| P | Play / stop |
| Tab | Maximise viewport |
| Esc | Deselect (shows World Settings) |
| Ctrl/⌘ + S, Z, Shift+Z, D | Save, undo, redo, duplicate |
| Delete | Delete actor |

In Play mode: WASD or arrows to move, Space to jump, Shift to run, mouse to look, R to restart, Esc to stop.

## Layout

| Path | What |
|------|------|
| `src/engine/runtime.ts` | World, sky, post-processing, prefab models, templates, behaviors and player physics |
| `src/engine/editor.ts` | Editor UI, tools, undo, persistence, share links, play mode |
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
    { "kind": "Coin", "name": "Coin 04", "color": "#ffc83d", "position": [0, 1.6, 9.5],
      "rotation": [0, 0, 0], "scale": [1, 1, 1], "visible": true, "behaviors": ["Collectible", "Spin"] }
  ]
}
```

Version 0.1 files (a bare actor array) still import.

## Deploy

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/pages.yml`.

## Third-party code

`src/components/` and `src/lib/{ascii,dither,gradient-engine}` are vendored from [asciicn](https://github.com/opencoredev/asciicn) (MIT), [dithercn](https://github.com/opencoredev/dithercn) (MIT) and the free [gradients.sh](https://gradients.sh/license) components (MIT) through the shadcn CLI. The engine is built on [three.js](https://threejs.org) (MIT).

## License

MIT. See [LICENSE](LICENSE).
