// Single multitrack timeline: one row per layer (groups indent their children), a bar for each
// layer's in/out range, diamonds for keyframes, and a playhead. Dragging the ruler scrubs.
import { useRef } from 'react';
import { PROPS, type Scene } from '../model/types';
import { layerRows } from '../model/tree';

interface TimelineProps {
  scene: Scene;
  t: number;
  selection: string[];
  onSeek: (ms: number) => void;
  onSelect: (id: string | null, additive: boolean) => void;
}

const LABEL_WIDTH = 200;

export function Timeline({ scene, t, selection, onSeek, onSelect }: TimelineProps) {
  const rulerRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const dur = scene.durationMs;
  const pct = (ms: number) => `${(ms / dur) * 100}%`;
  const rows = layerRows(scene);

  const msAt = (clientX: number): number => {
    const rect = rulerRef.current!.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(frac * dur);
  };

  const ticks: number[] = [];
  for (let s = 0; s * 1000 <= dur; s++) ticks.push(s);

  return (
    <div className="timeline" data-testid="timeline" style={{ ['--label-w' as string]: `${LABEL_WIDTH}px` }}>
      <div className="tl-row tl-ruler">
        <div className="tl-label">Layers</div>
        <div
          className="tl-track"
          ref={rulerRef}
          data-testid="ruler"
          aria-label="Timeline ruler"
          onPointerDown={(e) => {
            scrubbing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            onSeek(msAt(e.clientX));
          }}
          onPointerMove={(e) => {
            if (scrubbing.current) onSeek(msAt(e.clientX));
          }}
          onPointerUp={() => (scrubbing.current = false)}
          onPointerCancel={() => (scrubbing.current = false)}
        >
          {ticks.map((s) => (
            <span key={s} className="tick" style={{ left: pct(s * 1000) }}>
              {s}s
            </span>
          ))}
          <div className="playhead" style={{ left: pct(t) }} />
        </div>
      </div>

      {rows.map(({ layer, depth }) => {
        const keyTimes = new Set<number>();
        for (const prop of PROPS) for (const k of layer.keys[prop] ?? []) keyTimes.add(k.t);
        const active = selection.includes(layer.id);
        return (
          <div
            key={layer.id}
            className={`tl-row${active ? ' selected' : ''}`}
            data-testid="timeline-row"
            data-layer-name={layer.name}
          >
            <button
              type="button"
              className="tl-label"
              style={{ paddingLeft: 8 + depth * 14 }}
              aria-pressed={active}
              onClick={(e) => onSelect(layer.id, e.shiftKey)}
            >
              {layer.name}
            </button>
            <div className="tl-track" onClick={(e) => onSelect(layer.id, e.shiftKey)}>
              <div
                className={`tl-bar ${layer.type}`}
                style={{ left: pct(layer.inMs), width: pct(layer.outMs - layer.inMs) }}
                title={`${layer.inMs} to ${layer.outMs} ms`}
              />
              {[...keyTimes].map((kt) => (
                <span
                  key={kt}
                  className="key-marker"
                  data-testid="key-marker"
                  title={`keyframe at ${kt} ms`}
                  style={{ left: pct(kt) }}
                />
              ))}
              <div className="playhead" style={{ left: pct(t) }} />
            </div>
          </div>
        );
      })}
      {rows.length === 0 && <p className="muted tl-empty">No layers yet. Add a shape or text layer.</p>}
    </div>
  );
}
