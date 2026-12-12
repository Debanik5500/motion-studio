// Browser workflow tests (Chromium). They drive the real UI, read the real downloaded bytes,
// and reload the page so persistence is checked against IndexedDB, not React state.
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SHOTS = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));

test.beforeEach(async ({ page }) => {
  // Confirm dialogs (discard / delete / reset) so the flows continue; each is asserted via status text.
  page.on('dialog', (d) => void d.accept());
});

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Opened', { timeout: 15_000 });
}

async function seek(page: Page, ms: number) {
  await page.getByLabel('Seek').fill(String(ms));
  await expect(page.getByTestId('playhead-ms')).toHaveText(String(ms));
}

async function field(page: Page, label: string) {
  return page.getByLabel(label, { exact: true });
}

async function setField(page: Page, label: string, value: string) {
  const input = await field(page, label);
  await input.fill(value);
  await input.press('Enter');
}

async function downloadBytes(page: Page, click: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), bytes: readFileSync(path) };
}

test('builds a 10-second title, edits keyframes, saves, reloads and reopens with the same values', async ({ page }) => {
  await openApp(page);

  // New scene: blank, 10 seconds long.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Started a new scene');
  await expect(await field(page, 'Length (ms)')).toHaveValue('10000');
  await setField(page, 'Scene name', 'Launch title');

  // One text layer, centred on the 1280x720 canvas.
  await page.getByRole('button', { name: '+ Text' }).click();
  await setField(page, 'Text', 'LAUNCH');
  await expect(await field(page, 'x')).toHaveValue('640');
  await expect(await field(page, 'y')).toHaveValue('360');

  // Start keys for each animated property at t=0 (values are the current base values).
  for (const prop of ['x', 'opacity', 'scale', 'rotation']) {
    await page.getByRole('button', { name: `Key ${prop}` }).click();
  }
  // Seek to 1 second and set end values. Setting an animated property writes a key there.
  await seek(page, 1000);
  await setField(page, 'x', '900');
  await setField(page, 'opacity', '0.2');
  await setField(page, 'scale', '2');
  await setField(page, 'rotation', '90');

  // Scrub to the midpoint: easeInOut at u=0.5 is exactly halfway.
  await seek(page, 500);
  await expect(await field(page, 'x')).toHaveValue('770');
  await expect(await field(page, 'opacity')).toHaveValue('0.6');
  await expect(await field(page, 'scale')).toHaveValue('1.5');
  await expect(await field(page, 'rotation')).toHaveValue('45');

  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('status')).toContainText('Saved "Launch title"');
  await page.screenshot({ path: `${SHOTS}01-title-keyframes.png` });

  // Reload: nothing in React state survives, so the scene must come back from IndexedDB.
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Opened', { timeout: 15_000 });
  await expect(page.getByLabel('Scene name', { exact: true })).toHaveValue('Launch title');

  await page.getByLabel('Saved scenes').selectOption({ label: 'Launch title' });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Opened "Launch title"');

  // The exported project file carries the saved keyframes; compare them with the expected values.
  const exported = await downloadBytes(page, () => page.getByRole('button', { name: 'Export JSON' }).click());
  const scene = JSON.parse(exported.bytes.toString('utf8'));
  expect(scene.durationMs).toBe(10000);
  const text = scene.layers.find((l: { name: string }) => l.name === 'Text 1');
  expect(text.text).toBe('LAUNCH');
  const keysOf = (prop: string) => text.keys[prop].map((k: { t: number; v: number; ease: string }) => [k.t, k.v, k.ease]);
  expect(keysOf('x')).toEqual([
    [0, 640, 'easeInOut'],
    [1000, 900, 'easeInOut'],
  ]);
  expect(keysOf('opacity')).toEqual([
    [0, 1, 'easeInOut'],
    [1000, 0.2, 'easeInOut'],
  ]);
  expect(keysOf('scale')).toEqual([
    [0, 1, 'easeInOut'],
    [1000, 2, 'easeInOut'],
  ]);
  expect(keysOf('rotation')).toEqual([
    [0, 0, 'easeInOut'],
    [1000, 90, 'easeInOut'],
  ]);
});

test('selects a layer on the canvas, drags it, and one undo reverts the whole drag', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('button', { name: '+ Text' }).click();

  const box = (await page.getByTestId('stage').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 30, { steps: 6 });
  await page.mouse.up();

  // 60 x 30 CSS pixels on screen = scene pixels scaled by the canvas display size.
  const expectX = 640 + (60 * 1280) / box.width;
  const expectY = 360 + (30 * 720) / box.height;
  const x = Number(await (await field(page, 'x')).inputValue());
  const y = Number(await (await field(page, 'y')).inputValue());
  expect(Math.abs(x - expectX)).toBeLessThan(1.5);
  expect(Math.abs(y - expectY)).toBeLessThan(1.5);

  await page.locator('.brand').click();
  await page.keyboard.press('Control+z');
  await expect(await field(page, 'x')).toHaveValue('640');
  await expect(await field(page, 'y')).toHaveValue('360');
});

test('undo and redo revert and reapply a scene edit', async ({ page }) => {
  await openApp(page);
  const name = page.getByLabel('Scene name', { exact: true });
  const original = await name.inputValue();
  await setField(page, 'Scene name', 'Changed name');
  await expect(name).toHaveValue('Changed name');

  // Focus the page body so Ctrl+Z is handled by the app, not by the text field.
  await page.locator('.brand').click();
  await page.keyboard.press('Control+z');
  await expect(name).toHaveValue(original);

  await page.keyboard.press('Control+Shift+z');
  await expect(name).toHaveValue('Changed name');

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(name).toHaveValue(original);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(name).toHaveValue('Changed name');
});

test('PNG export at a given time has the exact pixels of that frame, and the same time always gives the same frame', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Saved scenes').selectOption({ label: 'Title card (sample)' });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Opened "Title card (sample)"');

  const exportAt = async (ms: number) => {
    await seek(page, ms);
    const file = await downloadBytes(page, () => page.getByRole('button', { name: 'Export PNG at playhead' }).click());
    expect(file.name).toBe(`title-card-sample-${ms}ms.png`);
    return PNG.sync.read(file.bytes);
  };
  const px = (png: PNG, x: number, y: number) => {
    const i = (png.width * y + x) * 4;
    return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
  };

  const frame = await exportAt(1300);
  await page.screenshot({ path: `${SHOTS}02-sample-frame-1300ms.png` });
  expect(frame.width).toBe(1280);
  expect(frame.height).toBe(720);
  // Background #0d1b2a.
  expect(px(frame, 5, 5)).toEqual([0x0d, 0x1b, 0x2a, 255]);
  // Accent bar: 640 px wide at scale 0.5 (320 px), 12 px tall at scale 0.5 (6 px), centred at (640, 430).
  // #f4b942 inside the bar, background outside it.
  expect(px(frame, 640, 430)).toEqual([0xf4, 0xb9, 0x42, 255]);
  expect(px(frame, 900, 430)).toEqual([0x0d, 0x1b, 0x2a, 255]);

  // Same time after seeking elsewhere gives byte-identical pixels.
  const again = await (async () => {
    await seek(page, 0);
    return exportAt(1300);
  })();
  expect(Buffer.compare(frame.data, again.data)).toBe(0);

  // A different time differs: at t=0 the bar has no width yet.
  const start = await exportAt(0);
  expect(px(start, 640, 430)).toEqual([0x0d, 0x1b, 0x2a, 255]);
});

test('plays, pauses and stops at the end of the scene', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Saved scenes').selectOption({ label: 'Orbit loop (sample)' });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Opened "Orbit loop (sample)"');

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Number(await page.getByTestId('playhead-ms').textContent()), { timeout: 5000 }).toBeGreaterThan(200);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await page.getByTestId('playhead-ms').textContent();
  await page.waitForTimeout(250);
  await expect(page.getByTestId('playhead-ms')).toHaveText(paused!);

  await seek(page, 5900);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('playhead-ms')).toHaveText('6000', { timeout: 5000 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('rejects an invalid import with a clear message and imports a valid project file', async ({ page }) => {
  await openApp(page);
  const input = page.getByLabel('Import JSON file');

  await input.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"schema":"other","version":1}') });
  await expect(page.getByRole('alert')).toContainText('Import failed: schema must be "motion-studio-scene"');

  await input.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await expect(page.getByRole('alert')).toContainText('File is not valid JSON');

  await input.setInputFiles(fileURLToPath(new URL('../../public/samples/orbit-loop-sample.json', import.meta.url)));
  await expect(page.getByRole('status')).toContainText('Imported "Orbit loop (sample)"');
  await expect(page.getByLabel('Scene name', { exact: true })).toHaveValue('Orbit loop (sample)');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('deletes a saved scene and resets the library to samples', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await setField(page, 'Scene name', 'Throwaway');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('status')).toContainText('Saved "Throwaway"');

  await page.getByLabel('Saved scenes').selectOption({ label: 'Throwaway' });
  await page.getByRole('button', { name: 'Delete saved', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Deleted "Throwaway"');
  await expect(page.getByLabel('Saved scenes').locator('option', { hasText: 'Throwaway' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Reset to samples', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Reset to samples (2 scenes)');
  await expect(page.getByLabel('Saved scenes').locator('option')).toHaveCount(2);
});
