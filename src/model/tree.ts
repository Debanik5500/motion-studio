// Display order for the layers panel and timeline: top of the stack first, children listed
// directly under their group. Validation rejects cycles, so the recursion always ends.
import type { Layer, Scene } from './types';

export interface LayerRow {
  layer: Layer;
  depth: number;
}

export function layerRows(scene: Scene): LayerRow[] {
  const rows: LayerRow[] = [];
  const visit = (parentId: string | null, depth: number) => {
    const children = scene.layers.filter((l) => l.parentId === parentId).reverse();
    for (const layer of children) {
      rows.push({ layer, depth });
      if (layer.type === 'group') visit(layer.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}
