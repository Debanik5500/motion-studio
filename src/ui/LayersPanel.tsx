import { layerRows } from '../model/tree';
import type { LayerType, Scene } from '../model/types';

interface LayersPanelProps {
  scene: Scene;
  selection: string[];
  onSelect: (id: string | null, additive: boolean) => void;
  onAdd: (type: LayerType) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}

export function LayersPanel({ scene, selection, onSelect, onAdd, onGroup, onUngroup, onMove, onDelete }: LayersPanelProps) {
  const hasSelection = selection.length > 0;
  const single = selection.length === 1;
  return (
    <section className="panel layers-panel" aria-label="Layers">
      <h2>Layers</h2>
      <div className="btn-row">
        <button type="button" onClick={() => onAdd('rect')}>+ Rect</button>
        <button type="button" onClick={() => onAdd('ellipse')}>+ Ellipse</button>
        <button type="button" onClick={() => onAdd('text')}>+ Text</button>
      </div>
      <div className="btn-row">
        <button type="button" onClick={onGroup} disabled={!hasSelection}>Group</button>
        <button type="button" onClick={onUngroup} disabled={!single}>Ungroup</button>
        <button type="button" onClick={() => onMove(1)} disabled={!single} aria-label="Move layer up">Up</button>
        <button type="button" onClick={() => onMove(-1)} disabled={!single} aria-label="Move layer down">Down</button>
        <button type="button" className="danger" onClick={onDelete} disabled={!hasSelection}>Delete layer</button>
      </div>
      <ul className="layer-list">
        {layerRows(scene).map(({ layer, depth }) => (
          <li key={layer.id}>
            <button
              type="button"
              data-testid="layer-row"
              className={`layer-row${selection.includes(layer.id) ? ' selected' : ''}`}
              style={{ paddingLeft: 8 + depth * 16 }}
              aria-pressed={selection.includes(layer.id)}
              onClick={(e) => onSelect(layer.id, e.shiftKey)}
            >
              <span className={`swatch ${layer.type}`} style={{ background: layer.fill }} aria-hidden="true" />
              <span className="layer-name">{layer.name}</span>
              <span className="muted">{layer.type}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
