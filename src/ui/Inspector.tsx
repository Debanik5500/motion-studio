// Properties of the selected layer at the playhead time. Editing a value writes a keyframe when
// the property is animated (or the Key button was used) and changes the base value otherwise.
import { valueAt } from '../model/interpolate';
import { setKeyEase, setPropAt, toggleKey, updateLayer } from '../model/edit';
// All validation runs inside `edit`, so a rejected value is reported by the app, not thrown from a handler.
import { EASES, PROPS, type Ease, type Layer, type Prop, type Scene } from '../model/types';
import { Field } from './Field';

interface InspectorProps {
  scene: Scene;
  layer: Layer | null;
  t: number;
  /** Applies a scene edit as one undo step. Returns false, and shows the reason, when it is rejected. */
  edit: (fn: (s: Scene) => Scene) => boolean;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function Inspector({ scene, layer, t, edit }: InspectorProps) {
  if (!layer) {
    return (
      <section className="panel inspector" aria-label="Inspector">
        <h2>Inspector</h2>
        <p className="muted">Select a layer to edit it.</p>
        <p className="muted">
          Scene {scene.width} x {scene.height}, {scene.fps} fps, {scene.durationMs} ms.
        </p>
      </section>
    );
  }
  const id = layer.id;
  const num = (raw: string, what: string, min?: number): number => {
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) throw new Error(`${what} must be a number`);
    if (min !== undefined && n < min) throw new Error(`${what} must be at least ${min}`);
    return n;
  };

  return (
    <section className="panel inspector" aria-label="Inspector">
      <h2>{layer.name}</h2>
      <p className="muted">
        {layer.type} layer at {t} ms
      </p>

      <h3>Layer</h3>
      <Field label="Name" value={layer.name} onCommit={(raw) => edit((s) => updateLayer(s, id, { name: nonEmpty(raw) }))} />
      <label className="field inline">
        <input
          type="checkbox"
          aria-label="Visible"
          checked={layer.visible}
          onChange={(e) => edit((s) => updateLayer(s, id, { visible: e.target.checked }))}
        />
        <span>Visible</span>
      </label>
      <Field
        label="In (ms)"
        type="number"
        value={layer.inMs}
        min={0}
        max={scene.durationMs}
        onCommit={(raw) =>
          edit((s) => {
            const inMs = num(raw, 'In', 0);
            if (!Number.isInteger(inMs) || inMs >= layer.outMs) throw new Error('In must be an integer before Out');
            return updateLayer(s, id, { inMs });
          })
        }
      />
      <Field
        label="Out (ms)"
        type="number"
        value={layer.outMs}
        min={0}
        max={scene.durationMs}
        onCommit={(raw) =>
          edit((s) => {
            const outMs = num(raw, 'Out', 1);
            if (!Number.isInteger(outMs) || outMs > scene.durationMs || outMs <= layer.inMs) {
              throw new Error(`Out must be an integer after In and at most ${scene.durationMs}`);
            }
            return updateLayer(s, id, { outMs });
          })
        }
      />

      {layer.type !== 'group' && layer.type !== 'text' && (
        <>
          <Field label="Width" type="number" value={layer.width} min={0} onCommit={(raw) => edit((s) => updateLayer(s, id, { width: num(raw, 'Width', 0) }))} />
          <Field label="Height" type="number" value={layer.height} min={0} onCommit={(raw) => edit((s) => updateLayer(s, id, { height: num(raw, 'Height', 0) }))} />
        </>
      )}
      {layer.type === 'text' && (
        <>
          <Field label="Text" value={layer.text} onCommit={(raw) => edit((s) => updateLayer(s, id, { text: raw }))} />
          <Field
            label="Font size"
            type="number"
            value={layer.fontSize}
            min={1}
            onCommit={(raw) => edit((s) => updateLayer(s, id, { fontSize: num(raw, 'Font size', 1) }))}
          />
        </>
      )}
      {layer.type !== 'group' && (
        <Field
          label="Fill"
          value={layer.fill}
          onCommit={(raw) =>
            edit((s) => {
              if (!HEX.test(raw)) throw new Error('Fill must be a #rrggbb colour');
              return updateLayer(s, id, { fill: raw });
            })
          }
        />
      )}

      <h3>Transform and keyframes</h3>
      <table className="props">
        <thead>
          <tr>
            <th>Property</th>
            <th>Value</th>
            <th>Key</th>
            <th>Ease</th>
          </tr>
        </thead>
        <tbody>
          {PROPS.map((prop) => (
            <PropRow key={prop} layer={layer} prop={prop} t={t} edit={edit} />
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Ease applies from a key to the next key. Hold keeps the value until the next key.
      </p>
    </section>
  );
}

function PropRow({ layer, prop, t, edit }: { layer: Layer; prop: Prop; t: number; edit: InspectorProps['edit'] }) {
  const id = layer.id;
  const keys = layer.keys[prop] ?? [];
  const value = valueAt(layer.keys[prop], layer.transform[prop], t);
  const keyHere = keys.find((k) => k.t === t);
  return (
    <tr>
      <td>{prop}</td>
      <td>
        <Field
          label={prop}
          hideLabel
          type="number"
          step={prop === 'opacity' ? 0.01 : 1}
          value={value}
          onCommit={(raw) =>
            edit((s) => {
              const v = Number(raw);
              if (raw.trim() === '' || !Number.isFinite(v)) throw new Error(`${prop} must be a number`);
              if (prop === 'scale' && v <= 0) throw new Error('scale must be greater than 0');
              if (prop === 'opacity' && (v < 0 || v > 1)) throw new Error('opacity must be between 0 and 1');
              return setPropAt(s, id, prop, t, v);
            })
          }
        />
      </td>
      <td>
        <button
          type="button"
          aria-label={`Key ${prop}`}
          aria-pressed={!!keyHere}
          onClick={() => edit((s) => toggleKey(s, id, prop, t))}
        >
          {keyHere ? 'Remove key' : 'Add key'}
        </button>
      </td>
      <td>
        <select
          aria-label={`Ease ${prop}`}
          disabled={!keyHere}
          value={keyHere?.ease ?? 'easeInOut'}
          onChange={(e) => edit((s) => setKeyEase(s, id, prop, t, e.target.value as Ease))}
        >
          {EASES.map((ease) => (
            <option key={ease} value={ease}>
              {ease}
            </option>
          ))}
        </select>
        <span className="muted small"> {keys.length} key{keys.length === 1 ? '' : 's'}</span>
      </td>
    </tr>
  );
}

function nonEmpty(raw: string): string {
  const v = raw.trim();
  if (v.length === 0) throw new Error('Name cannot be empty');
  return v;
}
