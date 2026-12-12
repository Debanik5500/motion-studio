// JSON project import/export: round trip through real bytes, and clear errors for bad files.
import { describe, expect, it } from 'vitest';
import { fileSlug, parseProjectJson, projectJson } from '../../src/io/files';
import { titleSample, orbitSample } from '../../src/model/samples';
import { validateScene } from '../../src/model/validate';

const clone = <T>(v: T): any => JSON.parse(JSON.stringify(v));

describe('project JSON round trip', () => {
  it.each([
    ['title', titleSample],
    ['orbit', orbitSample],
  ])('exports and re-imports the %s sample without any change', (_name, make) => {
    const text = projectJson(make());
    const res = parseProjectJson(text);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.scene).toEqual(make());
  });

  it('writes a trailing newline and stable two-space JSON', () => {
    const text = projectJson(titleSample());
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.startsWith('{\n  "schema": "motion-studio-scene"')).toBe(true);
  });

  it('sorts keys by time on import so evaluation order is stable', () => {
    const data = clone(titleSample());
    data.layers[1].keys.x = [
      { t: 1200, v: 0, ease: 'hold' },
      { t: 0, v: -340, ease: 'easeInOut' },
    ];
    const res = parseProjectJson(JSON.stringify(data));
    expect(res.ok && res.scene.layers[1].keys.x!.map((k) => k.t)).toEqual([0, 1200]);
  });

  it('derives a safe file name from the scene name', () => {
    expect(fileSlug('Title card (sample)')).toBe('title-card-sample');
    expect(fileSlug('  ¡¡  ')).toBe('scene');
  });
});

describe('project JSON validation errors', () => {
  const errorsFor = (mutate: (d: any) => void): string[] => {
    const data = clone(titleSample());
    mutate(data);
    const res = validateScene(data);
    if (res.ok) throw new Error('expected validation to fail');
    return res.errors;
  };

  it('rejects text that is not JSON', () => {
    const res = parseProjectJson('{"schema": ');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toMatch(/^File is not valid JSON: /);
  });

  it('rejects a scene from another schema version and says which versions are supported', () => {
    const errs = errorsFor((d) => (d.version = 2));
    expect(errs).toEqual(['unsupported scene version 2 (this app reads version 1)']);
  });

  it('rejects an unknown property name in keys', () => {
    const errs = errorsFor((d) => (d.layers[1].keys.z = [{ t: 0, v: 1, ease: 'linear' }]));
    expect(errs).toContain('layers[1].keys: unknown property "z"');
  });

  it('rejects two keys at the same time', () => {
    const errs = errorsFor((d) => (d.layers[1].keys.x = [{ t: 0, v: 1, ease: 'linear' }, { t: 0, v: 2, ease: 'linear' }]));
    expect(errs).toContain('layers[1].keys.x[1]: two keys at t=0');
  });

  it('rejects an ease that the app does not know', () => {
    const errs = errorsFor((d) => (d.layers[1].keys.x[0].ease = 'bounce'));
    expect(errs).toContain('layers[1].keys.x[0].ease must be one of hold, linear, easeInOut');
  });

  it('rejects a negative base scale but accepts 0', () => {
    const errs = errorsFor((d) => (d.layers[2].transform.scale = -1));
    expect(errs).toContain('layers[2].transform.scale must be a finite number in its allowed range');
    expect(validateScene(titleSample()).ok).toBe(true);
  });

  it('rejects an in point at or after the out point', () => {
    const errs = errorsFor((d) => {
      d.layers[2].inMs = 5000;
      d.layers[2].outMs = 5000;
    });
    expect(errs).toContain('layers[2]: inMs and outMs must be integers with inMs < outMs inside the scene');
  });

  it('rejects a parent that is not a group', () => {
    const errs = errorsFor((d) => (d.layers[1].parentId = 'accent-bar'));
    expect(errs).toContain('layer "headline": parent "accent-bar" is not a group');
  });

  it('rejects a group hierarchy cycle', () => {
    const errs = errorsFor((d) => {
      d.layers[0].parentId = 'title-group';
    });
    expect(errs.some((e) => /group hierarchy contains a cycle/.test(e))).toBe(true);
  });

  it('rejects a scene length above the limit', () => {
    const errs = errorsFor((d) => (d.durationMs = 60001));
    expect(errs).toContain('durationMs must be an integer from 100 to 60000');
  });

  it('caps the error list so a very broken file stays readable', () => {
    const errs = errorsFor((d) => (d.layers = d.layers.map(() => ({}))));
    expect(errs.length).toBeLessThanOrEqual(20);
    expect(errs.length).toBeGreaterThan(0);
  });
});
