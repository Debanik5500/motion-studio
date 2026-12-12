# Motion Studio

An offline, deterministic 2D motion-graphics editor for titles and simple animated scenes. You build a scene from rectangles, ellipses and text, animate position, rotation, scale and opacity with keyframes, scrub a timeline, and save scenes in your browser. Any time you seek to gives the same frame, whatever order you got there in.

Runs entirely in the browser. No network calls, no accounts, no external assets, no sound.

## Features (implemented)

- **Scene canvas**: Canvas 2D stage. Click a layer to select it, shift-click to add to the selection, drag to move it (one undo step per drag).
- **Layers and groups**: add rectangles, ellipses and text; group and ungroup top-level layers; reorder; delete. Groups supply a transform to their children.
- **Inspector**: name, visibility, in/out range, size, text, font size, fill, and transform values at the playhead.
- **Keyframes**: per property (x, y, scale, rotation, opacity). Add or remove a key at the playhead, set an ease per key (`hold`, `linear`, `easeInOut`). Editing an animated property writes a key at the playhead.
- **Timeline**: one multitrack timeline with a row per layer, group children indented, layer in/out bars, keyframe markers and a playhead. Drag on the ruler to scrub.
- **Playback**: Play, Pause, Start, and a seek slider. Playback stops at the scene end.
- **Saved scenes**: IndexedDB store with a versioned schema. Save, open, delete, and Reset to samples.
- **Undo / redo**: buttons, and Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y (outside text fields).
- **Import / export**: JSON project files (export and import, with validation errors listed by field); PNG still export at the playhead time.
- **Examples**: two original animated samples, "Title card (sample)" (10 s) and "Orbit loop (sample)" (6 s), fully editable.

## Limitations

- Save is explicit. Unsaved edits live only in the open page until you save.
- Opening another scene, creating a new scene, and deleting a saved scene ask for confirmation.
- Importing a file with the same id as a saved scene overwrites that record when you save.
- Only PNG still export. No video, no frame sequences, no SVG/HTML export.
- Keys are interpolated per property; there is no curve editor and no motion path.
- Timeline rows cannot be dragged or resized yet; change in/out in the inspector.
- Scene background, canvas size and fps are fixed by the sample and the blank scene; the UI edits name and length only.

## FEATURES_AND_LIMITS

| Area | Status |
| --- | --- |
| Scene canvas, shapes, text, selection, drag | Implemented |
| Layers, groups, group/ungroup, reorder | Implemented |
| Position, rotation, scale, opacity keys; hold/linear/easeInOut | Implemented |
| Single multitrack timeline, playhead, scrub, play/pause | Implemented |
| IndexedDB saved scenes (versioned schema), reset to samples | Implemented |
| Undo / redo | Implemented |
| JSON import / export with validation; PNG still export | Implemented |
| Nested compositions with local clocks, time remapping | Reserved: M1 |
| Curve editor, motion path, snapping, presets | Reserved: M1 |
| Bezier path editing, shape morphing, masks, stroke reveal | Reserved: M2 |
| Named controls, linked expressions, reusable rigs | Reserved: M3 |
| Preview caching, worker-based frame export, frame hashes | Reserved: M4 |

The reserved items are future milestones. None of them is built or stubbed here.

## Requirements

- Node.js. Verified on Node 25.2.1 (npm 11.6.2). The `vitest` 5 dependency lists Node 22, 24 and 26 as supported engines, so npm prints an engine warning on Node 25. Node 24 LTS is the safer choice.
- A Chromium-based browser for the e2e tests (Playwright downloads its own Chromium).

## Commands

```bash
npm ci                     # install exact dependencies from package-lock.json
npm run dev                # dev server at http://127.0.0.1:5202
npm start                  # production build, then preview server at http://127.0.0.1:5202
npm run build              # typecheck (tsc -b) and build to dist/
npm test                   # Vitest unit and integration tests
npx playwright install chromium   # once, to get the browser used by the e2e tests
npm run test:e2e           # Playwright browser workflows (builds and serves on 5202)
npm run test:all           # npm test, then npm run test:e2e
npm run reset              # rewrite public/samples/*.json from the code samples
```

To reset the in-browser library to the samples, click **Reset to samples** in the app (this replaces all saved scenes in this browser).

Export from the app: **Export JSON** downloads `<scene-name>.json`; **Export PNG at playhead** downloads `<scene-name>-<ms>ms.png` at the scene's pixel size (1280 x 720 for the samples).

The files in `public/samples/` are the two sample scenes as importable project files. Use **Import JSON** to load one.

## Offline note

All code, fonts (system fonts only) and sample data are local. The app makes no network requests at runtime. Only `npm ci` and the one-time Playwright browser download need a network.

## Project layout

- `src/model/`: scene types, keyframe interpolation, evaluation, pure edits, history, validation, samples, layer ordering.
- `src/render/draw.ts`: Canvas 2D drawing and hit testing.
- `src/storage/db.ts`: IndexedDB store (`idb`), versioned migrations.
- `src/io/files.ts`: project JSON and PNG export.
- `src/ui/`: stage, timeline, layers panel, inspector, field component.
- `tests/unit`, `tests/integration`, `tests/e2e`: Vitest and Playwright tests.
- `docs/screenshots/`: screenshots of the working workflows, written by the e2e run.

See `ARCHITECTURE.md` for the data model, schema versions and evaluation rules.
