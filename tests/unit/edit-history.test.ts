import { describe, expect, it } from 'vitest';
import { commit, createHistory, redo, replace, undo } from '../../src/model/history';
import { groupLayers, setDuration, setPropAt, toggleKey, ungroupLayer } from '../../src/model/edit';
import { blankScene, titleSample } from '../../src/model/samples';
import { layerRows } from '../../src/model/tree';

describe('keyframe edits', () => {
  it('toggleKey adds a key at the current interpolated value, then removes it', () => {
    const s0 = titleSample();
    // Headline x runs -340 -> 0 over 0..1200 ms, so the value at 600 ms is -170.
    const s1 = toggleKey(s0, 'headline', 'x', 600);
    const keys = s1.layers.find((l) => l.id === 'headline')!.keys.x!;
    expect(keys.map((k) => [k.t, k.v])).toEqual([
      [0, -340],
      [600, -170],
      [1200, 0],
    ]);
    const s2 = toggleKey(s1, 'headline', 'x', 600);
    expect(s2.layers.find((l) => l.id === 'headline')!.keys.x!.map((k) => k.t)).toEqual([0, 1200]);
  });

  it('setPropAt on an animated property writes a key, and on a static one changes the base value', () => {
    const s = setPropAt(titleSample(), 'accent-bar', 'scale', 1500, 0.25);
    const bar = s.layers.find((l) => l.id === 'accent-bar')!;
    expect(bar.keys.scale!.find((k) => k.t === 1500)).toEqual({ t: 1500, v: 0.25, ease: 'easeInOut' });
    const s2 = setPropAt(titleSample(), 'pulse-dot', 'x', 0, 300);
    const dot = s2.layers.find((l) => l.id === 'pulse-dot')!;
    expect(dot.transform.x).toBe(300);
    expect(dot.keys.x).toBeUndefined();
  });

  it('setDuration drops keys after the new end', () => {
    const s = setDuration(titleSample(), 2500);
    const group = s.layers.find((l) => l.id === 'title-group')!;
    expect(s.durationMs).toBe(2500);
    expect(group.keys.opacity).toBeUndefined();
    const tagline = s.layers.find((l) => l.id === 'tagline')!;
    expect(tagline.outMs).toBe(2500);
  });
});

describe('groups', () => {
  it('groups top-level layers without moving them, and ungroups only identity groups', () => {
    const base = blankScene('g');
    const withTwo = {
      ...base,
      layers: [
        { ...titleSample().layers[1], id: 'a', parentId: null },
        { ...titleSample().layers[2], id: 'b', parentId: null },
      ],
    };
    const grouped = groupLayers(withTwo, ['a', 'b']);
    const group = grouped.layers.find((l) => l.type === 'group')!;
    expect(group.transform).toEqual({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 });
    expect(grouped.layers.filter((l) => l.parentId === group.id).map((l) => l.id).sort()).toEqual(['a', 'b']);

    const moved = { ...grouped, layers: grouped.layers.map((l) => (l.id === group.id ? { ...l, transform: { ...l.transform, x: 5 } } : l)) };
    expect(ungroupLayer(moved, group.id).error).toMatch(/Reset the group transform/);
    expect(ungroupLayer(grouped, group.id).scene.layers.every((l) => l.parentId === null)).toBe(true);
  });

  it('layerRows lists children under their group, top of the stack first', () => {
    const rows = layerRows(titleSample()).map((r) => `${r.depth}:${r.layer.id}`);
    expect(rows).toEqual(['0:pulse-dot', '0:title-group', '1:tagline', '1:accent-bar', '1:headline']);
  });
});

describe('history', () => {
  it('commit, undo and redo move through snapshots; replace does not add a step', () => {
    let h = createHistory('a');
    h = commit(h, 'b');
    h = replace(h, 'b2');
    h = commit(h, 'c');
    expect(h.present).toBe('c');
    h = undo(h);
    expect(h.present).toBe('b2');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe('b2');
    h = redo(h);
    expect(h.present).toBe('c');
  });

  it('a new commit clears the redo stack', () => {
    let h = commit(createHistory(1), 2);
    h = undo(h);
    h = commit(h, 3);
    expect(h.future).toEqual([]);
  });
});
