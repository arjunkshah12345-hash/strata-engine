# Strata Engine

An open-source, browser-based 3D level editor and runtime, built with TypeScript and three.js.

## Features

- **Editor**: outliner with search and visibility toggles, inspector for transform, color and visibility, and move/rotate/scale gizmos.
- **Asset browser**: prefab cards rendered live (Tower, Pine, Boulder, Crate, Platform, Sphere, Lamp, Spawn).
- **Undo/redo** (80 steps), duplicate, delete, frame selection, grid, wide viewport.
- **Play-in-editor**: first-person from the Spawn actor, with WASD, mouse look, Space to jump, gravity, and collision with actors.
- **Scenes**: save to localStorage, export and import JSON (imports are validated).
- **Renderer**: soft shadows, fog, and instanced environment decoration.

## Run

```sh
npm install
npm run dev     # http://localhost:5173
npm run build   # type-check + production build into dist/
```

## Shortcuts

| Key | Action |
|-----|--------|
| Q / W / E / R | Select / Move / Rotate / Scale |
| F | Frame selection |
| P | Play / stop |
| Tab | Toggle wide viewport |
| Ctrl/⌘ + S, Z, Shift+Z, D | Save, undo, redo, duplicate |
| Delete | Delete actor |

## Layout

- `runtime.ts`: world, prefab models, play-mode physics
- `editor.ts`: editor UI, tools, persistence
- `style.css`: editor theme

## License

MIT. See [LICENSE](LICENSE).
