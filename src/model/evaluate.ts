import { IDENTITY, localMatrix, multiply, type Matrix } from './geometry';
import { valueAt } from './interpolate';
import type { Layer, Prop, Scene, Transform } from './types';

export interface ResolvedLayer {
  /** Transform in the parent's space (after keyframes are applied). */
  transform: Transform;
  /** Matrix from layer space to scene pixels, including every ancestor group. */
  world: Matrix;
  /** Opacity multiplied through all ancestors. */
  opacity: number;
  /** False when the layer, or any ancestor, is hidden or outside its in/out range at this time. */
  active: boolean;
}

export type Resolution = Map<string, ResolvedLayer>;

/**
 * Evaluates every layer at scene time t. The result depends only on (scene, t), never on the
 * previous calls, so seeking in any order gives identical values.
 */
export function resolveScene(scene: Scene, t: number): Resolution {
  const byId = new Map<string, Layer>();
  for (const layer of scene.layers) byId.set(layer.id, layer);
  const out: Resolution = new Map();

  const resolve = (layer: Layer, depth: number): ResolvedLayer => {
    const cached = out.get(layer.id);
    if (cached) return cached;
    // Validation rejects cycles; the depth guard keeps a bad in-memory scene from recursing forever.
    if (depth > scene.layers.length) throw new Error(`Layer hierarchy cycle at "${layer.id}"`);

    const animated = (prop: Prop) => valueAt(layer.keys[prop], layer.transform[prop], t);
    const transform: Transform = {
      x: animated('x'),
      y: animated('y'),
      scale: animated('scale'),
      rotation: animated('rotation'),
      opacity: animated('opacity'),
    };
    const local = localMatrix(transform.x, transform.y, transform.scale, transform.rotation);
    const parent = layer.parentId ? byId.get(layer.parentId) : undefined;
    const parentResolved = parent ? resolve(parent, depth + 1) : null;

    const inRange = layer.visible && t >= layer.inMs && t < layer.outMs;
    const resolved: ResolvedLayer = {
      transform,
      world: parentResolved ? multiply(parentResolved.world, local) : local,
      opacity: (parentResolved ? parentResolved.opacity : 1) * clamp01(transform.opacity),
      active: inRange && (parentResolved ? parentResolved.active : true),
    };
    out.set(layer.id, resolved);
    return resolved;
  };

  for (const layer of scene.layers) resolve(layer, 0);
  return out;
}

/** Returns the identity-based world matrix for a layer that does not exist in the resolution. */
export function worldOf(resolution: Resolution, id: string): Matrix {
  return resolution.get(id)?.world ?? IDENTITY;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
