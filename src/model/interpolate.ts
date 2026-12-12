import type { Ease, Key } from './types';

/** Easing curve on the unit interval. Pure, so the same input always gives the same output. */
export function easeValue(ease: Ease, u: number): number {
  if (ease === 'hold') return 0;
  if (ease === 'linear') return u;
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/**
 * Value of one animated property at time t. `keys` must be sorted by t with unique times.
 * Before the first key and after the last key the value is held. Without keys, `base` is returned.
 */
export function valueAt(keys: readonly Key[] | undefined, base: number, t: number): number {
  if (!keys || keys.length === 0) return base;
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (t <= first.t) return first.v;
  if (t >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t < b.t) {
      const u = (t - a.t) / (b.t - a.t);
      const e = easeValue(a.ease, u);
      if (a.ease === 'hold') return a.v;
      return a.v + (b.v - a.v) * e;
    }
  }
  return last.v;
}
