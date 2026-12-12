import { useEffect, useMemo, useRef } from 'react';
import { resolveScene, type Resolution } from '../model/evaluate';
import { applyVector, invert, IDENTITY, type Matrix } from '../model/geometry';
import { drawScene, hitTest, layerSize } from '../render/draw';
import type { Scene } from '../model/types';

interface StageProps {
  scene: Scene;
  t: number;
  selection: string[];
  onSelect: (id: string | null, additive: boolean) => void;
  /** Called on every pointer move while dragging. `base` is the scene before the drag began. */
  onMovePreview: (base: Scene, id: string, t: number, x: number, y: number) => void;
  onMoveEnd: (base: Scene) => void;
}

interface Drag {
  id: string;
  base: Scene;
  startPx: number;
  startPy: number;
  startX: number;
  startY: number;
  parentInv: Matrix;
}

/** Scene canvas: draws the frame at time t, selects layers and drags them. */
export function Stage({ scene, t, selection, onSelect, onMovePreview, onMoveEnd }: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const resolution: Resolution = useMemo(() => resolveScene(scene, t), [scene, t]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawScene(ctx, scene, t, resolution);
    for (const id of selection) {
      const layer = scene.layers.find((l) => l.id === id);
      const r = resolution.get(id);
      if (!layer || !r || !r.active) continue;
      const { w, h } = layerSize(ctx, layer);
      const [a, b, c, d, e, f] = r.world;
      const scale = Math.hypot(a, b) || 1;
      ctx.setTransform(a, b, c, d, e, f);
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([8 / scale, 6 / scale]);
      ctx.strokeStyle = id === selection[selection.length - 1] ? '#3ec5b0' : '#8aa0b8';
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([]);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }, [scene, t, selection, resolution]);

  const toScene = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) / rect.width) * scene.width,
      ((e.clientY - rect.top) / rect.height) * scene.height,
    ];
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const [px, py] = toScene(e);
    const id = hitTest(ctx, scene, resolution, px, py);
    const additive = e.shiftKey;
    onSelect(id, additive);
    if (!id || additive) return;
    const layer = scene.layers.find((l) => l.id === id)!;
    const r = resolution.get(id)!;
    const parentWorld = layer.parentId ? resolution.get(layer.parentId)?.world ?? IDENTITY : IDENTITY;
    dragRef.current = {
      id,
      base: scene,
      startPx: px,
      startPy: py,
      startX: r.transform.x,
      startY: r.transform.y,
      parentInv: invert(parentWorld) ?? IDENTITY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const [px, py] = toScene(e);
    const [dx, dy] = applyVector(drag.parentInv, px - drag.startPx, py - drag.startPy);
    onMovePreview(drag.base, drag.id, t, drag.startX + dx, drag.startY + dy);
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    onMoveEnd(drag.base);
  };

  return (
    <canvas
      ref={canvasRef}
      className="stage"
      width={scene.width}
      height={scene.height}
      aria-label="Scene canvas"
      data-testid="stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
