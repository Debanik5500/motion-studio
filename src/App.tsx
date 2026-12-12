// App shell: owns the scene history, playhead, selection and saved-scene state. Every scene edit
// goes through commit() so it is one undo step; drags use replace() and commit once on release.
import { useEffect, useRef, useState } from 'react';
import { commit, createHistory, redo, replace, undo, type History } from './model/history';
import {
  addLayer,
  createLayer,
  groupLayers,
  moveLayer,
  removeLayer,
  setDuration,
  setPropAt,
  ungroupLayer,
} from './model/edit';
import { blankScene, sampleScenes, titleSample } from './model/samples';
import { MAX_DURATION_MS, type LayerType, type Scene } from './model/types';
import { fileSlug, downloadBlob, parseProjectJson, projectJson, renderPng } from './io/files';
import {
  deleteScene,
  listScenes,
  loadScene,
  openStudio,
  resetToSamples,
  saveScene,
  type StudioDatabase,
} from './storage/db';
import { Stage } from './ui/Stage';
import { Timeline } from './ui/Timeline';
import { LayersPanel } from './ui/LayersPanel';
import { Inspector } from './ui/Inspector';
import { Field } from './ui/Field';

interface SavedRecord {
  id: string;
  name: string;
}

const TITLE_ID = 'sample-title';

export function App() {
  const [hist, setHist] = useState<History<Scene>>(() => createHistory(titleSample()));
  const [saved, setSaved] = useState<Scene | null>(null);
  const [db, setDb] = useState<StudioDatabase | null>(null);
  const [records, setRecords] = useState<SavedRecord[]>([]);
  const [chosen, setChosen] = useState('');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [status, setStatus] = useState('Loading saved scenes...');
  const [errors, setErrors] = useState<string[]>([]);

  const scene = hist.present;
  const dirty = saved !== scene;
  const sel = selection.filter((id) => scene.layers.some((l) => l.id === id));
  const focusId = sel[sel.length - 1];
  const focused = scene.layers.find((l) => l.id === focusId) ?? null;
  const durationRef = useRef(scene.durationMs);
  durationRef.current = scene.durationMs;
  const tRef = useRef(t);
  tRef.current = t;

  const say = (msg: string) => {
    setStatus(msg);
    setErrors([]);
  };
  const fail = (msg: string | string[]) => {
    setStatus('');
    setErrors(Array.isArray(msg) ? msg : [msg]);
  };

  /** Applies a scene edit as one undo step. Rejected edits (thrown errors) are shown, not applied. */
  const edit = (fn: (s: Scene) => Scene): boolean => {
    try {
      const next = fn(scene);
      setHist((h) => commit(h, next));
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    }
  };

  const refresh = async (database: StudioDatabase): Promise<SavedRecord[]> => {
    const list = await listScenes(database);
    setRecords(list);
    if (!list.some((r) => r.id === chosen)) setChosen(list[0]?.id ?? '');
    return list;
  };

  const adopt = (next: Scene) => {
    setHist(createHistory(next));
    setSaved(next);
    setT(0);
    setSelection([]);
    setPlaying(false);
  };

  // First run: seed the samples into an empty database, then open the most recent scene.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const database = await openStudio();
        if ((await listScenes(database)).length === 0) await resetToSamples(database, sampleScenes());
        const list = await listScenes(database);
        if (cancelled) return;
        setDb(database);
        setRecords(list);
        setChosen(list[0]?.id ?? '');
        const first = await loadScene(database, list[0].id);
        if (first?.ok) {
          adopt(first.scene);
          say(`Opened "${first.scene.name}"`);
        } else if (first) {
          fail(first.errors);
        }
      } catch (e) {
        if (!cancelled) fail(`Saved scenes are unavailable: ${(e as Error).message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Playback: wall-clock based, integer milliseconds, stops at the end of the scene.
  useEffect(() => {
    if (!playing) return;
    const startWall = performance.now();
    const startT = tRef.current;
    let raf = 0;
    const frame = (now: number) => {
      const next = startT + (now - startWall);
      if (next >= durationRef.current) {
        setT(durationRef.current);
        setPlaying(false);
        return;
      }
      setT(Math.floor(next));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z or Ctrl+Y redoes. Text fields keep their native undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        setHist((h) => undo(h));
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        setHist((h) => redo(h));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const seek = (ms: number) => {
    setPlaying(false);
    setT(Math.min(Math.max(0, Math.round(ms)), scene.durationMs));
  };

  const select = (id: string | null, additive: boolean) => {
    if (id === null) return setSelection([]);
    if (!additive) return setSelection([id]);
    setSelection(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  };

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    if (t >= scene.durationMs) setT(0);
    setPlaying(true);
  };

  // Drag from the stage: preview with replace() while moving, then one commit on release.
  const previewMove = (base: Scene, id: string, at: number, x: number, y: number) => {
    const next = setPropAt(setPropAt(base, id, 'x', at, x), id, 'y', at, y);
    setHist((h) => replace(h, next));
  };
  const endMove = (base: Scene) => {
    setHist((h) => (h.present === base ? h : commit(replace(h, base), h.present)));
  };

  const addShape = (type: LayerType) => {
    const layer = createLayer(scene, type, scene.layers.length);
    if (edit((s) => addLayer(s, layer))) setSelection([layer.id]);
  };

  const groupSelected = () => {
    const before = new Set(scene.layers.map((l) => l.id));
    const next = groupLayers(scene, sel);
    if (next === scene) return fail('Select top-level layers to group');
    const group = next.layers.find((l) => !before.has(l.id));
    if (edit(() => next) && group) setSelection([group.id]);
  };

  const ungroupFocused = () => {
    if (!focusId) return;
    const result = ungroupLayer(scene, focusId);
    if (result.error) return fail(result.error);
    edit(() => result.scene);
    setSelection([]);
  };

  const moveFocused = (delta: -1 | 1) => {
    if (focusId) edit((s) => moveLayer(s, focusId, delta));
  };

  const deleteSelected = () => {
    if (sel.length === 0) return;
    edit((s) => sel.reduce((acc, id) => removeLayer(acc, id), s));
    setSelection([]);
  };

  const setSceneName = (raw: string): boolean => {
    const name = raw.trim();
    if (!name) {
      fail('Scene name cannot be empty');
      return false;
    }
    return edit((s) => ({ ...s, name }));
  };

  const setLength = (raw: string): boolean => {
    const ms = Number(raw);
    if (!Number.isInteger(ms) || ms < 100 || ms > MAX_DURATION_MS) {
      fail(`Length must be a whole number of ms from 100 to ${MAX_DURATION_MS}`);
      return false;
    }
    const ok = edit((s) => setDuration(s, ms));
    if (ok) setT((cur) => Math.min(cur, ms));
    return ok;
  };

  const save = async () => {
    if (!db) return fail('Saved scenes are not available');
    try {
      await saveScene(db, scene);
      setSaved(scene);
      setChosen(scene.id);
      await refresh(db);
      say(`Saved "${scene.name}"`);
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const openChosen = async () => {
    if (!db || !chosen) return;
    if (dirty && !window.confirm('Discard unsaved changes and open another scene?')) return;
    try {
      const res = await loadScene(db, chosen);
      if (!res) return fail('That scene no longer exists');
      if (!res.ok) return fail(res.errors);
      adopt(res.scene);
      say(`Opened "${res.scene.name}"`);
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const deleteChosen = async () => {
    if (!db || !chosen) return;
    const rec = records.find((r) => r.id === chosen);
    if (!window.confirm(`Delete saved scene "${rec?.name ?? chosen}"? This cannot be undone.`)) return;
    try {
      await deleteScene(db, chosen);
      if (chosen === scene.id) setSaved(null);
      await refresh(db);
      say(`Deleted "${rec?.name ?? chosen}" from saved scenes`);
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const newScene = () => {
    if (dirty && !window.confirm('Discard unsaved changes and start a new scene?')) return;
    adopt(blankScene(`scene-${Date.now().toString(36)}`));
    say('Started a new scene. Save it to keep it.');
  };

  const resetSamples = async () => {
    if (!db) return;
    if (!window.confirm('Replace all saved scenes with the two samples?')) return;
    try {
      await resetToSamples(db, sampleScenes());
      const list = await refresh(db);
      const res = await loadScene(db, TITLE_ID);
      if (res?.ok) adopt(res.scene);
      say(`Reset to samples (${list.length} scenes)`);
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const importFile = async (file: File) => {
    const res = parseProjectJson(await file.text());
    if (!res.ok) return fail(res.errors.map((e) => `Import failed: ${e}`));
    setHist((h) => commit(h, res.scene));
    setSelection([]);
    say(`Imported "${res.scene.name}". Save to keep it in the saved list.`);
  };

  const exportJson = () => {
    downloadBlob(new Blob([projectJson(scene)], { type: 'application/json' }), `${fileSlug(scene.name)}.json`);
    say(`Exported ${fileSlug(scene.name)}.json`);
  };

  const exportPng = async () => {
    try {
      const blob = await renderPng(scene, t);
      downloadBlob(blob, `${fileSlug(scene.name)}-${t}ms.png`);
      say(`Exported PNG frame at ${t} ms`);
    } catch (e) {
      fail((e as Error).message);
    }
  };

  return (
    <div className="app">
      <header className="toolbar">
        <strong className="brand">Motion Studio</strong>
        <Field label="Scene name" value={scene.name} onCommit={setSceneName} />
        <Field
          label="Length (ms)"
          type="number"
          value={scene.durationMs}
          min={100}
          max={MAX_DURATION_MS}
          onCommit={setLength}
        />
        <div className="btn-row">
          <button type="button" onClick={() => setHist((h) => undo(h))} disabled={hist.past.length === 0}>
            Undo
          </button>
          <button type="button" onClick={() => setHist((h) => redo(h))} disabled={hist.future.length === 0}>
            Redo
          </button>
          <button type="button" onClick={newScene}>New</button>
          <button type="button" onClick={save} disabled={!db}>
            Save{dirty ? ' *' : ''}
          </button>
        </div>
        <div className="btn-row">
          <label className="field inline">
            <span className="sr-only">Saved scenes</span>
            <select aria-label="Saved scenes" value={chosen} onChange={(e) => setChosen(e.target.value)} disabled={!db}>
              {records.length === 0 && <option value="">No saved scenes</option>}
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={openChosen} disabled={!chosen}>Open</button>
          <button type="button" className="danger" onClick={deleteChosen} disabled={!chosen}>Delete saved</button>
          <button type="button" onClick={resetSamples} disabled={!db}>Reset to samples</button>
        </div>
        <div className="btn-row">
          <button type="button" onClick={exportJson}>Export JSON</button>
          <label className="button-like">
            Import JSON
            <input
              type="file"
              accept="application/json,.json"
              aria-label="Import JSON file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </label>
          <button type="button" onClick={exportPng}>Export PNG at playhead</button>
        </div>
      </header>

      <div className="status" role="status" aria-live="polite">
        {status}
      </div>
      {errors.length > 0 && (
        <div className="errors" role="alert">
          <strong>Could not complete that action:</strong>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="workspace">
        <LayersPanel
          scene={scene}
          selection={sel}
          onSelect={select}
          onAdd={addShape}
          onGroup={groupSelected}
          onUngroup={ungroupFocused}
          onMove={moveFocused}
          onDelete={deleteSelected}
        />

        <main className="center">
          <div className="stage-wrap">
            <Stage
              scene={scene}
              t={t}
              selection={sel}
              onSelect={select}
              onMovePreview={previewMove}
              onMoveEnd={endMove}
            />
          </div>
          <div className="transport">
            <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" onClick={() => seek(0)}>Start</button>
            <input
              type="range"
              aria-label="Seek"
              min={0}
              max={scene.durationMs}
              step={1}
              value={t}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span className="timecode" data-testid="playhead-ms">
              {t}
            </span>
            <span className="muted">ms of {scene.durationMs}</span>
          </div>
          <Timeline scene={scene} t={t} selection={sel} onSeek={seek} onSelect={select} />
        </main>

        <Inspector scene={scene} layer={focused} t={t} edit={edit} />
      </div>
      {dirty && <p className="muted small footer-note">Unsaved changes. Save writes this scene to IndexedDB in this browser.</p>}
    </div>
  );
}
