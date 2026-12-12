import { describe, expect, it } from 'vitest';
import { easeValue, valueAt } from '../../src/model/interpolate';
import type { Key } from '../../src/model/types';

const k = (t: number, v: number, ease: Key['ease'] = 'linear'): Key => ({ t, v, ease });

describe('easeValue', () => {
  it('maps the unit interval with the expected curves', () => {
    expect(easeValue('linear', 0.25)).toBe(0.25);
    expect(easeValue('easeInOut', 0)).toBe(0);
    expect(easeValue('easeInOut', 0.25)).toBeCloseTo(0.0625, 10);
    expect(easeValue('easeInOut', 0.5)).toBe(0.5);
    expect(easeValue('easeInOut', 0.75)).toBeCloseTo(0.9375, 10);
    expect(easeValue('easeInOut', 1)).toBe(1);
  });
});

describe('valueAt', () => {
  it('returns the base value when a property has no keys', () => {
    expect(valueAt(undefined, 5, 1234)).toBe(5);
    expect(valueAt([], 5, 1234)).toBe(5);
  });

  it('linearly interpolates between keys at exact times', () => {
    const keys = [k(0, 0), k(1000, 100)];
    expect(valueAt(keys, 0, 0)).toBe(0);
    expect(valueAt(keys, 0, 250)).toBe(25);
    expect(valueAt(keys, 0, 500)).toBe(50);
    expect(valueAt(keys, 0, 999)).toBeCloseTo(99.9, 10);
    expect(valueAt(keys, 0, 1000)).toBe(100);
  });

  it('holds the first value before the first key and the last value after the last key', () => {
    const keys = [k(1000, 10), k(2000, 20)];
    expect(valueAt(keys, 0, -50)).toBe(10);
    expect(valueAt(keys, 0, 0)).toBe(10);
    expect(valueAt(keys, 0, 2000)).toBe(20);
    expect(valueAt(keys, 0, 9999)).toBe(20);
  });

  it('uses the ease of the key that starts a segment', () => {
    expect(valueAt([k(0, 0, 'easeInOut'), k(1000, 100, 'linear')], 0, 250)).toBeCloseTo(6.25, 10);
    expect(valueAt([k(0, 0, 'easeInOut'), k(1000, 100, 'linear')], 0, 500)).toBe(50);
    expect(valueAt([k(0, 0, 'easeInOut'), k(1000, 100, 'linear')], 0, 750)).toBeCloseTo(93.75, 10);
  });

  it('holds the start value across a hold segment', () => {
    const keys = [k(0, 10, 'hold'), k(1000, 20, 'linear')];
    expect(valueAt(keys, 0, 1)).toBe(10);
    expect(valueAt(keys, 0, 999)).toBe(10);
    expect(valueAt(keys, 0, 1000)).toBe(20);
  });

  it('picks the right segment in a three-key track', () => {
    const keys = [k(0, 0), k(1000, 100), k(2000, 0)];
    expect(valueAt(keys, 0, 500)).toBe(50);
    expect(valueAt(keys, 0, 1000)).toBe(100);
    expect(valueAt(keys, 0, 1500)).toBe(50);
    expect(valueAt(keys, 0, 1750)).toBe(25);
  });
});
