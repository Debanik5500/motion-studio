// Project-file import/export and PNG still rendering. Browser-only parts are isolated here.
import { validateScene, type ValidationResult } from '../model/validate';
import { resolveScene } from '../model/evaluate';
import { drawScene } from '../render/draw';
import type { Scene } from '../model/types';

export function projectJson(scene: Scene): string {
  return `${JSON.stringify(scene, null, 2)}\n`;
}

export function parseProjectJson(text: string): ValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`File is not valid JSON: ${(e as Error).message}`] };
  }
  return validateScene(data);
}

export function fileSlug(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'scene';
}

/** Renders the scene at time t to a PNG blob at the scene's pixel size. */
export async function renderPng(scene: Scene, t: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = scene.width;
  canvas.height = scene.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available in this browser');
  drawScene(ctx, scene, t, resolveScene(scene, t));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  return blob;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
