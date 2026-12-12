import { describe, expect, it } from 'vitest';
import { applyPoint } from '../../src/model/geometry';
import { resolveScene } from '../../src/model/evaluate';
import { orbitSample, titleSample } from '../../src/model/samples';
import type { Layer, Scene } from '../../src/model/types';

const near = (a: [number, number], b: [number, number]) => {
  expect(a[0]).toBeCloseTo(b[0], 9);
  expect(a[1]).toBeCloseTo(b[1], 9);
};

const origin = (scene: Scene, t: number, id: string): [number, number] => {
  const r = resolveScene(scene, t).get(id);
  if (!r) throw new Error(`no layer ${id}`);
  return applyPoint(r.world, 0, 0);
};

describe('title sample at exact times (1280x720, group at 640,360)', () => {
  const scene = titleSample();

  it('places the headline at its keyed start, midpoint and end', () => {
    // Headline local x: -340 at t=0, 0 at t=1200, easeInOut in between. Group origin is (640, 360).
    near(origin(scene, 0, 'headline'), [300, 320]);
    near(origin(scene, 600, 'headline'), [470, 320]);
    near(origin(scene, 1200, 'headline'), [640, 320]);
    near(origin(scene, 5000, 'headline'), [640, 320]);
  });

  it('fades the headline in with easeInOut and holds it at 1', () => {
    expect(resolveScene(scene, 0).get('headline')!.opacity).toBe(0);
    expect(resolveScene(scene, 500).get('headline')!.opacity).toBe(0.5);
    expect(resolveScene(scene, 1000).get('headline')!.opacity).toBe(1);
  });

  it('scales the accent bar from 0 to 1 between 800 and 1800 ms', () => {
    expect(resolveScene(scene, 800).get('accent-bar')!.transform.scale).toBe(0);
    expect(resolveScene(scene, 1300).get('accent-bar')!.transform.scale).toBe(0.5);
    near(origin(scene, 1300, 'accent-bar'), [640, 430]);
    expect(resolveScene(scene, 1800).get('accent-bar')!.transform.scale).toBe(1);
  });

  it('multiplies group opacity into every child', () => {
    // Group fades 1 -> 0 between 8000 and 9000 ms.
    const mid = resolveScene(scene, 8500);
    expect(mid.get('title-group')!.opacity).toBe(0.5);
    expect(mid.get('headline')!.opacity).toBe(0.5);
    expect(resolveScene(scene, 9000).get('headline')!.opacity).toBe(0);
  });

  it('keeps the tagline hidden until 2000 ms and halfway at 2500 ms', () => {
    expect(resolveScene(scene, 1999).get('tagline')!.opacity).toBe(0);
    expect(resolveScene(scene, 2500).get('tagline')!.opacity).toBe(0.5);
  });

  it('is inactive at and after the scene end', () => {
    expect(resolveScene(scene, 9999).get('headline')!.active).toBe(true);
    expect(resolveScene(scene, 10000).get('headline')!.active).toBe(false);
  });
});

describe('orbit sample', () => {
  it('rotates the wheel linearly over the 6 second loop', () => {
    const scene = orbitSample();
    expect(resolveScene(scene, 1500).get('wheel')!.transform.rotation).toBeCloseTo(90, 9);
    expect(resolveScene(scene, 6000).get('wheel')!.transform.rotation).toBe(360);
  });
});

describe('hand-built scenes', () => {
  const layer = (over: Partial<Layer>): Layer => ({
    id: 'a',
    name: 'a',
    type: 'rect',
    parentId: null,
    inMs: 0,
    outMs: 1000,
    visible: true,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    keys: {},
    width: 10,
    height: 10,
    fill: '#ffffff',
    text: '',
    fontSize: 0,
    ...over,
  });
  const scene = (layers: Layer[]): Scene => ({
    schema: 'motion-studio-scene',
    version: 1,
    id: 's',
    name: 's',
    width: 100,
    height: 100,
    fps: 30,
    durationMs: 1000,
    background: '#000000',
    layers,
  });

  it('uses inMs inclusive and outMs exclusive for visibility', () => {
    const s = scene([layer({ inMs: 100, outMs: 200 })]);
    expect(resolveScene(s, 99).get('a')!.active).toBe(false);
    expect(resolveScene(s, 100).get('a')!.active).toBe(true);
    expect(resolveScene(s, 199).get('a')!.active).toBe(true);
    expect(resolveScene(s, 200).get('a')!.active).toBe(false);
  });

  it('multiplies opacity through nested groups', () => {
    const group = layer({ id: 'g', type: 'group', transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 0.5 } });
    const child = layer({ id: 'c', parentId: 'g', transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 0.5 } });
    const r = resolveScene(scene([group, child]), 0).get('c')!;
    expect(r.opacity).toBe(0.25);
  });

  it('composes parent translation and scale into the child world matrix', () => {
    const group = layer({ id: 'g', type: 'group', transform: { x: 100, y: 50, scale: 2, rotation: 0, opacity: 1 } });
    const child = layer({ id: 'c', parentId: 'g', transform: { x: 10, y: 0, scale: 1, rotation: 0, opacity: 1 } });
    near(origin(scene([group, child]), 0, 'c'), [120, 50]);
  });

  it('is independent of seek order (1000 pseudo-random seeks match fresh evaluations)', () => {
    const s = orbitSample();
    const times: number[] = [];
    let seed = 7;
    for (let i = 0; i < 1000; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      times.push(seed % (s.durationMs + 1));
    }
    const snapshot = (t: number) => JSON.stringify([...resolveScene(s, t).entries()]);
    const reference = new Map(times.map((t) => [t, snapshot(t)]));
    // Walk the same times back to front, then sequentially, and compare each result.
    for (const t of [...times].reverse()) expect(snapshot(t)).toBe(reference.get(t));
    for (const t of [...times].sort((a, b) => a - b)) expect(snapshot(t)).toBe(reference.get(t));
  });

  it('throws on a hierarchy cycle instead of recursing forever', () => {
    const a = layer({ id: 'a', type: 'group', parentId: 'b' });
    const b = layer({ id: 'b', type: 'group', parentId: 'a' });
    expect(() => resolveScene(scene([a, b]), 0)).toThrow(/cycle/);
  });
});
