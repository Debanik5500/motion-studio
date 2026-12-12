// Canvas 2D drawing and hit testing. drawScene is a pure function of (scene, t): the same input
// always paints the same pixels, which is what the PNG export tests rely on.
import { invert, applyPoint } from '../model/geometry';
import { resolveScene, type Resolution } from '../model/evaluate';
import type { Layer, Scene } from '../model/types';

export const TEXT_FONT_FAMILY = 'Arial, Helvetica, sans-serif';

export function textFont(fontSize: number): string {
  return `700 ${fontSize}px ${TEXT_FONT_FAMILY}`;
}

/** Paints the scene at time t. Hidden, inactive and group layers are skipped. */
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, t: number, res: Resolution = resolveScene(scene, t)): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = scene.background;
  ctx.fillRect(0, 0, scene.width, scene.height);

  for (const layer of scene.layers) {
    const r = res.get(layer.id);
    if (!r || !r.active || layer.type === 'group') continue;
    const [a, b, c, d, e, f] = r.world;
    ctx.setTransform(a, b, c, d, e, f);
    ctx.globalAlpha = r.opacity;
    ctx.fillStyle = layer.fill;
    drawShape(ctx, layer);
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function drawShape(ctx: CanvasRenderingContext2D, layer: Layer): void {
  if (layer.type === 'rect') {
    ctx.fillRect(-layer.width / 2, -layer.height / 2, layer.width, layer.height);
  } else if (layer.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(0, 0, layer.width / 2, layer.height / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (layer.type === 'text') {
    ctx.font = textFont(layer.fontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(layer.text, 0, 0);
  }
}

/** Local-space size of a layer, used for selection outlines and hit testing. */
export function layerSize(ctx: CanvasRenderingContext2D, layer: Layer): { w: number; h: number } {
  if (layer.type === 'text') {
    ctx.font = textFont(layer.fontSize);
    return { w: Math.max(1, ctx.measureText(layer.text).width), h: layer.fontSize };
  }
  return { w: layer.width, h: layer.height };
}

/** Topmost active leaf layer under a scene-space point, or null. */
export function hitTest(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  res: Resolution,
  px: number,
  py: number,
): string | null {
  for (let i = scene.layers.length - 1; i >= 0; i--) {
    const layer = scene.layers[i];
    const r = res.get(layer.id);
    if (!r || !r.active || layer.type === 'group') continue;
    const inv = invert(r.world);
    if (!inv) continue;
    const [lx, ly] = applyPoint(inv, px, py);
    const { w, h } = layerSize(ctx, layer);
    if (layer.type === 'ellipse') {
      if ((lx * lx) / ((w / 2) ** 2) + (ly * ly) / ((h / 2) ** 2) <= 1) return layer.id;
    } else if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) {
      return layer.id;
    }
  }
  return null;
}
