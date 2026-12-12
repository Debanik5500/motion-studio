// Validates untrusted scene JSON (imports, IndexedDB records). Returns a normalised Scene or a
// list of human-readable errors. Keys are sorted on the way out so evaluation stays stable.
import {
  EASES,
  LAYER_TYPES,
  MAX_DURATION_MS,
  MAX_LAYERS,
  PROPS,
  SCHEMA_VERSION,
  type Key,
  type Layer,
  type Prop,
  type Scene,
} from './types';

export type ValidationResult = { ok: true; scene: Scene } | { ok: false; errors: string[] };

const MAX_ERRORS = 20;
const HEX = /^#[0-9a-fA-F]{6}$/;

interface Sink {
  errors: string[];
  add(msg: string): void;
}

function sink(): Sink {
  const errors: string[] = [];
  return {
    errors,
    add(msg) {
      if (errors.length < MAX_ERRORS) errors.push(msg);
    },
  };
}

export function validateScene(input: unknown): ValidationResult {
  const s = sink();
  if (!isObject(input)) return { ok: false, errors: ['Scene must be a JSON object'] };

  if (input.schema !== 'motion-studio-scene') s.add('schema must be "motion-studio-scene"');
  if (input.version !== SCHEMA_VERSION) {
    s.add(`unsupported scene version ${String(input.version)} (this app reads version ${SCHEMA_VERSION})`);
  }
  if (typeof input.id !== 'string' || input.id.length === 0) s.add('id must be a non-empty string');
  if (typeof input.name !== 'string' || input.name.trim().length === 0) s.add('name must be a non-empty string');
  const width = int(input.width, 1, 4096);
  const height = int(input.height, 1, 4096);
  const fps = int(input.fps, 1, 120);
  const durationMs = int(input.durationMs, 100, MAX_DURATION_MS);
  if (width === null) s.add('width must be an integer from 1 to 4096');
  if (height === null) s.add('height must be an integer from 1 to 4096');
  if (fps === null) s.add('fps must be an integer from 1 to 120');
  if (durationMs === null) s.add(`durationMs must be an integer from 100 to ${MAX_DURATION_MS}`);
  if (typeof input.background !== 'string' || !HEX.test(input.background)) s.add('background must be a #rrggbb colour');

  const layers: Layer[] = [];
  if (!Array.isArray(input.layers)) {
    s.add('layers must be an array');
  } else if (input.layers.length > MAX_LAYERS) {
    s.add(`a scene can hold at most ${MAX_LAYERS} layers`);
  } else {
    const ids = new Set<string>();
    input.layers.forEach((raw, i) => {
      const layer = validateLayer(raw, `layers[${i}]`, durationMs ?? MAX_DURATION_MS, s);
      if (!layer) return;
      if (ids.has(layer.id)) s.add(`layers[${i}]: duplicate id "${layer.id}"`);
      ids.add(layer.id);
      layers.push(layer);
    });
    checkHierarchy(layers, s);
  }

  if (s.errors.length > 0 || width === null || height === null || fps === null || durationMs === null) {
    return { ok: false, errors: s.errors };
  }
  return {
    ok: true,
    scene: {
      schema: 'motion-studio-scene',
      version: SCHEMA_VERSION,
      id: input.id as string,
      name: (input.name as string).trim(),
      width,
      height,
      fps,
      durationMs,
      background: input.background as string,
      layers,
    },
  };
}

function validateLayer(raw: unknown, where: string, duration: number, s: Sink): Layer | null {
  if (!isObject(raw)) {
    s.add(`${where}: must be an object`);
    return null;
  }
  const before = s.errors.length;
  if (!(LAYER_TYPES as readonly unknown[]).includes(raw.type)) {
    s.add(`${where}: type must be one of ${LAYER_TYPES.join(', ')}`);
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0) s.add(`${where}: id must be a non-empty string`);
  if (typeof raw.name !== 'string') s.add(`${where}: name must be a string`);
  if (raw.parentId !== null && typeof raw.parentId !== 'string') s.add(`${where}: parentId must be null or a string`);
  const inMs = int(raw.inMs, 0, duration);
  const outMs = int(raw.outMs, 0, duration);
  if (inMs === null || outMs === null || inMs >= outMs) {
    s.add(`${where}: inMs and outMs must be integers with inMs < outMs inside the scene`);
  }
  if (typeof raw.visible !== 'boolean') s.add(`${where}: visible must be true or false`);

  const t = isObject(raw.transform) ? raw.transform : {};
  if (!isObject(raw.transform)) s.add(`${where}: transform must be an object`);
  const transform = {
    x: finite(t.x, `${where}.transform.x`, s),
    y: finite(t.y, `${where}.transform.y`, s),
    // 0 is allowed: an animated layer often starts collapsed (the title sample's bar scales up from 0).
    scale: finite(t.scale, `${where}.transform.scale`, s, (v) => v >= 0),
    rotation: finite(t.rotation, `${where}.transform.rotation`, s),
    opacity: finite(t.opacity, `${where}.transform.opacity`, s, (v) => v >= 0 && v <= 1),
  };

  const keys: Layer['keys'] = {};
  if (raw.keys !== undefined && !isObject(raw.keys)) s.add(`${where}: keys must be an object`);
  if (isObject(raw.keys)) {
    for (const prop of Object.keys(raw.keys)) {
      if (!(PROPS as readonly string[]).includes(prop)) {
        s.add(`${where}.keys: unknown property "${prop}"`);
        continue;
      }
      keys[prop as Prop] = validateKeys(raw.keys[prop], `${where}.keys.${prop}`, duration, s);
    }
  }

  const width = finite(raw.width, `${where}.width`, s, (v) => v >= 0);
  const height = finite(raw.height, `${where}.height`, s, (v) => v >= 0);
  if (typeof raw.fill !== 'string' || !HEX.test(raw.fill)) s.add(`${where}: fill must be a #rrggbb colour`);
  if (typeof raw.text !== 'string') s.add(`${where}: text must be a string`);
  // Shapes store 0 here; only text layers draw with it.
  const fontSize = finite(raw.fontSize, `${where}.fontSize`, s, (v) => v >= 0 && v <= 1000);

  if (s.errors.length !== before) return null;
  return {
    id: raw.id as string,
    name: raw.name as string,
    type: raw.type as Layer['type'],
    parentId: (raw.parentId as string | null) ?? null,
    inMs: inMs as number,
    outMs: outMs as number,
    visible: raw.visible as boolean,
    transform: transform as Layer['transform'],
    keys,
    width: width as number,
    height: height as number,
    fill: raw.fill as string,
    text: raw.text as string,
    fontSize: fontSize as number,
  };
}

function validateKeys(raw: unknown, where: string, duration: number, s: Sink): Key[] {
  if (!Array.isArray(raw)) {
    s.add(`${where} must be an array`);
    return [];
  }
  const out: Key[] = [];
  const seen = new Set<number>();
  raw.forEach((k, i) => {
    const at = `${where}[${i}]`;
    if (!isObject(k)) {
      s.add(`${at} must be an object`);
      return;
    }
    const t = int(k.t, 0, Math.min(duration, MAX_DURATION_MS));
    const v = finite(k.v, `${at}.v`, s);
    const ease = (EASES as readonly unknown[]).includes(k.ease) ? (k.ease as Key['ease']) : null;
    if (t === null) s.add(`${at}.t must be an integer millisecond time inside the scene`);
    if (ease === null) s.add(`${at}.ease must be one of ${EASES.join(', ')}`);
    if (t !== null) {
      if (seen.has(t)) s.add(`${at}: two keys at t=${t}`);
      seen.add(t);
    }
    if (t !== null && v !== null && ease !== null) out.push({ t, v, ease });
  });
  return out.sort((a, b) => a.t - b.t);
}

function checkHierarchy(layers: Layer[], s: Sink) {
  const byId = new Map(layers.map((l) => [l.id, l]));
  for (const layer of layers) {
    if (layer.parentId === null) continue;
    const parent = byId.get(layer.parentId);
    if (!parent) s.add(`layer "${layer.id}": parentId "${layer.parentId}" does not exist`);
    else if (parent.type !== 'group') s.add(`layer "${layer.id}": parent "${parent.id}" is not a group`);
  }
  for (const layer of layers) {
    let cursor: Layer | undefined = layer;
    for (let steps = 0; cursor?.parentId && steps <= layers.length; steps++) {
      cursor = byId.get(cursor.parentId);
      if (cursor?.id === layer.id) {
        s.add(`layer "${layer.id}": group hierarchy contains a cycle`);
        return;
      }
    }
  }
}

function int(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function finite(v: unknown, where: string, s: Sink, check?: (n: number) => boolean): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || (check && !check(v))) {
    s.add(`${where} must be a finite number${check ? ' in its allowed range' : ''}`);
    return null;
  }
  return v;
}

function isObject(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
