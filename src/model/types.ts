// Scene data model. A scene is plain JSON: it is what gets saved to IndexedDB,
// exported as a project file, and validated on import (see validate.ts).

export const SCHEMA_VERSION = 1;
export const MAX_LAYERS = 500;
export const MAX_DURATION_MS = 60_000;

export const PROPS = ['x', 'y', 'scale', 'rotation', 'opacity'] as const;
export type Prop = (typeof PROPS)[number];

// How the segment that starts at a key is interpolated towards the next key.
export const EASES = ['hold', 'linear', 'easeInOut'] as const;
export type Ease = (typeof EASES)[number];

export interface Key {
  /** Time in integer milliseconds, scene-local. */
  t: number;
  v: number;
  ease: Ease;
}

export const LAYER_TYPES = ['group', 'rect', 'ellipse', 'text'] as const;
export type LayerType = (typeof LAYER_TYPES)[number];

export interface Transform {
  x: number;
  y: number;
  /** Uniform scale factor, 1 = 100%. */
  scale: number;
  /** Degrees, clockwise in screen space. */
  rotation: number;
  /** 0..1 */
  opacity: number;
}

export interface Layer {
  id: string;
  name: string;
  type: LayerType;
  /** Id of a group layer this layer belongs to, or null for top-level. */
  parentId: string | null;
  /** The layer is drawn only while inMs <= t < outMs (local to the scene). */
  inMs: number;
  outMs: number;
  visible: boolean;
  /** Base values, used for any property that has no keyframes. */
  transform: Transform;
  /** Animated properties. A property with at least one key ignores its base value. */
  keys: Partial<Record<Prop, Key[]>>;
  /** Size for rect and ellipse layers (centred on the layer origin). */
  width: number;
  height: number;
  /** Fill colour for shapes and text, as a CSS colour string. */
  fill: string;
  /** Text content and font size for text layers. */
  text: string;
  fontSize: number;
}

export interface Scene {
  schema: 'motion-studio-scene';
  version: number;
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  background: string;
  /** Bottom-to-top draw order. Groups only supply a transform; leaves draw in this order. */
  layers: Layer[];
}
