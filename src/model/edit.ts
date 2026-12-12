// Pure scene edits. Each function returns a new Scene and never mutates its input,
// so the history stack can keep snapshots safely.
import { valueAt } from './interpolate';
import {
  MAX_LAYERS,
  type Ease,
  type Layer,
  type LayerType,
  type Prop,
  type Scene,
  type Transform,
} from './types';

const PALETTE = ['#f4b942', '#3ec5b0', '#ef6c57', '#7aa7ff', '#e7e3d4', '#b583f0'];

export function newId(prefix = 'l'): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function createLayer(scene: Scene, type: LayerType, index: number): Layer {
  const color = PALETTE[index % PALETTE.length];
  return {
    id: newId(),
    name: `${type === 'rect' ? 'Rectangle' : type === 'ellipse' ? 'Ellipse' : type === 'text' ? 'Text' : 'Group'} ${index + 1}`,
    type,
    parentId: null,
    inMs: 0,
    outMs: scene.durationMs,
    visible: true,
    transform: { x: scene.width / 2, y: scene.height / 2, scale: 1, rotation: 0, opacity: 1 },
    keys: {},
    width: type === 'text' ? 0 : 240,
    height: type === 'text' ? 0 : 160,
    fill: color,
    text: type === 'text' ? 'Title' : '',
    fontSize: 96,
  };
}

/** Changes the scene length. Keys and layer ranges past the new end are dropped or clamped. */
export function setDuration(scene: Scene, durationMs: number): Scene {
  const layers = scene.layers.map((l) => {
    const keys: Layer['keys'] = {};
    for (const prop of Object.keys(l.keys) as Prop[]) {
      const kept = (l.keys[prop] ?? []).filter((k) => k.t <= durationMs);
      if (kept.length > 0) keys[prop] = kept;
    }
    const inMs = Math.min(l.inMs, durationMs - 1);
    return { ...l, keys, inMs, outMs: Math.min(Math.max(l.outMs, inMs + 1), durationMs) };
  });
  return { ...scene, durationMs, layers };
}

export function addLayer(scene: Scene, layer: Layer): Scene {
  if (scene.layers.length >= MAX_LAYERS) throw new Error(`A scene can hold at most ${MAX_LAYERS} layers`);
  return { ...scene, layers: [...scene.layers, layer] };
}

export function updateLayer(scene: Scene, id: string, patch: Partial<Layer>): Scene {
  return mapLayer(scene, id, (layer) => ({ ...layer, ...patch }));
}

export function setBase(scene: Scene, id: string, patch: Partial<Transform>): Scene {
  return mapLayer(scene, id, (layer) => ({ ...layer, transform: { ...layer.transform, ...patch } }));
}

/**
 * Sets a property value at time t. If the property is animated, this writes a key at t (keeping
 * the easing of an existing key there). Otherwise it changes the base value.
 */
export function setPropAt(scene: Scene, id: string, prop: Prop, t: number, v: number): Scene {
  return mapLayer(scene, id, (layer) => {
    const keys = layer.keys[prop];
    if (!keys || keys.length === 0) {
      return { ...layer, transform: { ...layer.transform, [prop]: v } };
    }
    return { ...layer, keys: { ...layer.keys, [prop]: upsertKey(keys, { t, v, ease: 'easeInOut' }) } };
  });
}

/** Adds a key at t if none exists, otherwise removes it. The first key takes the current value. */
export function toggleKey(scene: Scene, id: string, prop: Prop, t: number): Scene {
  return mapLayer(scene, id, (layer) => {
    const keys = layer.keys[prop] ?? [];
    const existing = keys.find((k) => k.t === t);
    if (existing) {
      const rest = keys.filter((k) => k.t !== t);
      const nextKeys = { ...layer.keys };
      if (rest.length === 0) delete nextKeys[prop];
      else nextKeys[prop] = rest;
      return { ...layer, keys: nextKeys };
    }
    const current = valueAt(keys, layer.transform[prop], t);
    return { ...layer, keys: { ...layer.keys, [prop]: upsertKey(keys, { t, v: current, ease: 'easeInOut' }) } };
  });
}

export function setKeyEase(scene: Scene, id: string, prop: Prop, t: number, ease: Ease): Scene {
  return mapLayer(scene, id, (layer) => {
    const keys = layer.keys[prop];
    if (!keys) return layer;
    return { ...layer, keys: { ...layer.keys, [prop]: keys.map((k) => (k.t === t ? { ...k, ease } : k)) } };
  });
}

export function removeLayer(scene: Scene, id: string): Scene {
  const doomed = new Set<string>([id]);
  // Descendants go with their group. Repeat until no new children are found.
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of scene.layers) {
      if (!doomed.has(l.id) && l.parentId && doomed.has(l.parentId)) {
        doomed.add(l.id);
        grew = true;
      }
    }
  }
  return { ...scene, layers: scene.layers.filter((l) => !doomed.has(l.id)) };
}

export function moveLayer(scene: Scene, id: string, delta: -1 | 1): Scene {
  const i = scene.layers.findIndex((l) => l.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= scene.layers.length) return scene;
  const layers = [...scene.layers];
  [layers[i], layers[j]] = [layers[j], layers[i]];
  return { ...scene, layers };
}

/**
 * Wraps the given top-level layers in a new group. The group has an identity transform,
 * so nothing moves on screen.
 */
export function groupLayers(scene: Scene, ids: string[]): Scene {
  const picked = scene.layers.filter((l) => ids.includes(l.id) && l.parentId === null);
  if (picked.length === 0) return scene;
  const group = createLayer(scene, 'group', scene.layers.length);
  group.name = `Group ${scene.layers.filter((l) => l.type === 'group').length + 1}`;
  group.transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
  group.inMs = Math.min(...picked.map((l) => l.inMs));
  group.outMs = Math.max(...picked.map((l) => l.outMs));
  const pickedIds = new Set(picked.map((l) => l.id));
  const firstIndex = scene.layers.findIndex((l) => pickedIds.has(l.id));
  const layers = scene.layers.map((l) => (pickedIds.has(l.id) ? { ...l, parentId: group.id } : l));
  layers.splice(firstIndex, 0, group);
  return { ...scene, layers };
}

/**
 * Removes a group and frees its children. Only allowed when the group's own transform is the
 * identity and has no keys, because otherwise the children would visibly jump.
 */
export function ungroupLayer(scene: Scene, groupId: string): { scene: Scene; error?: string } {
  const group = scene.layers.find((l) => l.id === groupId);
  if (!group || group.type !== 'group') return { scene, error: 'Select a group to ungroup' };
  const t = group.transform;
  const identity = t.x === 0 && t.y === 0 && t.scale === 1 && t.rotation === 0 && t.opacity === 1;
  if (!identity || Object.keys(group.keys).length > 0) {
    return { scene, error: 'Reset the group transform and remove its keys before ungrouping' };
  }
  const layers = scene.layers
    .filter((l) => l.id !== groupId)
    .map((l) => (l.parentId === groupId ? { ...l, parentId: null } : l));
  return { scene: { ...scene, layers } };
}

export function mapLayer(scene: Scene, id: string, fn: (layer: Layer) => Layer): Scene {
  let found = false;
  const layers = scene.layers.map((l) => {
    if (l.id !== id) return l;
    found = true;
    return fn(l);
  });
  return found ? { ...scene, layers } : scene;
}

export function upsertKey(keys: readonly { t: number; v: number; ease: Ease }[], key: { t: number; v: number; ease: Ease }) {
  const rest = keys.filter((k) => k.t !== key.t);
  rest.push(key);
  rest.sort((a, b) => a.t - b.t);
  return rest;
}
