# Architecture

Motion Studio is a React shell over a pure TypeScript model. The model has no DOM dependency, so the evaluator, the edits and the validator are tested directly in Node.

## Data model

A scene is plain JSON (`src/model/types.ts`):

- `schema: "motion-studio-scene"`, `version: 1`, `id`, `name`
- `width`, `height` (pixels, 1 to 4096), `fps` (1 to 120), `durationMs` (100 to 60000), `background` (`#rrggbb`)
- `layers`: bottom-to-top draw order, at most 500.

A layer has `id`, `name`, `type` (`group`, `rect`, `ellipse`, `text`), `parentId` (a group or null), `inMs` / `outMs` (visible while `inMs <= t < outMs`), `visible`, a base `transform` (`x`, `y`, `scale`, `rotation`, `opacity`), `keys`, and shape fields (`width`, `height`, `fill`, `text`, `fontSize`).

`keys` maps each animated property to a sorted list of `{ t, v, ease }`. `t` is integer milliseconds in scene time. `ease` describes the segment that starts at that key: `hold`, `linear` or `easeInOut` (cubic in-out).

Groups only supply a transform and opacity to their children. Opacity multiplies through ancestors. Hierarchy cycles are rejected by validation.

## Evaluation

`resolveScene(scene, t)` (`src/model/evaluate.ts`) computes, for every layer:

- the animated transform at `t` (`valueAt` for each property),
- the world matrix (parent world times the local matrix),
- the effective opacity and an `active` flag (visible, in range, and all ancestors active).

Rules that make seeking order-independent:

- The result depends only on `(scene, t)`. Nothing is cached between calls, and the cache inside one call only memoises results for that call.
- Before the first key and after the last key the value is held.
- Between keys: `hold` returns the start value; `linear` and `easeInOut` interpolate between the two values using the start key's ease.
- A key exactly at `t` returns its value.

`drawScene` (`src/render/draw.ts`) paints the resolution onto a Canvas 2D context. PNG export renders the same function into an offscreen canvas at the scene's pixel size.

## Edits and history

`src/model/edit.ts` has pure functions `Scene -> Scene`. They never mutate their input.

`src/model/history.ts` keeps `past / present / future` snapshots (limit 200).

- `commit(h, next)`: one undo step.
- `replace(h, next)`: changes the present without a step (used while a stage drag is in progress).
- A drag previews with `replace`, then on release restores the drag's start scene and commits the final scene once. Undo therefore reverts a whole drag.

Changing an animated property writes a key at the playhead (`setPropAt`). Changing a static property updates the base value.

## Validation

`validateScene` (`src/model/validate.ts`) checks untrusted JSON from imports and from IndexedDB. It returns either a normalised `Scene` (keys sorted, unknown fields dropped) or up to 20 human-readable errors, each naming the path, for example `layers[1].keys.x[0].ease must be one of hold, linear, easeInOut`.

Validation runs on import and on every save. Loading from IndexedDB validates again, so a record written by a different version is reported rather than rendered.

## Storage

IndexedDB via `idb` (`src/storage/db.ts`).

- Database `motion-studio`, object store `scenes` keyed by `id`, index `by-updated`.
- Records: `{ id, name, updatedAt, scene }`.

### Schema versions

`MIGRATIONS` is an ordered array. `MIGRATIONS[i]` upgrades the database from version `i` to `i + 1`. `DB_VERSION = MIGRATIONS.length`.

- v1: create `scenes` with keyPath `id` and index `by-updated`.

To change the store, append a migration. Do not edit a shipped one. `openStudio` runs `MIGRATIONS.slice(oldVersion)`, so a database at any older version reaches the current one.

The scene JSON carries its own `version` (`SCHEMA_VERSION = 1` in `types.ts`). Validation rejects any other value with a message naming the supported version. A future scene version needs a migration function on import, not a change to the stored format.

## UI

`src/App.tsx` owns the history, playhead, selection, saved-scene list and status messages. Child components receive props and callbacks:

- `Stage`: canvas, hit testing and drag.
- `Timeline`: ruler scrub, layer rows, bars, keyframe markers, playhead.
- `LayersPanel`: add, group, ungroup, reorder, delete, selection.
- `Inspector`: values at the playhead, keyframe toggles, ease selection.
- `Field`: text or number input that commits on blur or Enter. It remembers the last applied text, so a blur after Enter cannot re-apply an old value, and it reverts to the last valid value when an edit is rejected.

Every edit goes through `App.edit`, which catches thrown validation errors and shows them in the alert region. Edits are never applied when rejected.

Playback is a `requestAnimationFrame` loop that computes time from the wall clock, rounds to integer milliseconds, and stops at the scene end.

## Tests

- `tests/unit`: interpolation at exact times, resolution of the samples at known times (for example headline x = 470 at 600 ms), group opacity multiplication, seek-order independence over 1000 pseudo-random times, cycle detection, keyframe edits, grouping, history.
- `tests/integration`: IndexedDB round trip across a closed and reopened connection (`fake-indexeddb`), refusal of invalid saves, list order, delete, reset; JSON round trip and validation messages.
- `tests/e2e`: Chromium workflows. The title build and reload check reads the exported JSON and compares keyframes exactly. The PNG test decodes the downloaded file with `pngjs` and checks exact pixel values at known coordinates, and that the same time always gives identical pixels.
