// Browser tests for grouping layers from the UI (with reload) and for scrubbing the timeline ruler.
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
});

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Opened', { timeout: 15_000 });
}

async function reopenSaved(page: Page, name: string) {
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Opened', { timeout: 15_000 });
  await page.getByLabel('Saved scenes').selectOption({ label: name });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(`Opened "${name}"`);
}

const layerRow = (page: Page, name: string) =>
  page.getByTestId('layer-row').filter({ hasText: name });

test('groups two shapes from the UI, shows the group, survives reload, and ungroups', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByLabel('Scene name', { exact: true }).fill('Grouped scene');
  await page.getByLabel('Scene name', { exact: true }).press('Enter');

  await page.getByRole('button', { name: '+ Rect' }).click();
  await page.getByRole('button', { name: '+ Ellipse' }).click();
  await expect(layerRow(page, 'Rectangle 1')).toHaveCount(1);
  await expect(layerRow(page, 'Ellipse 2')).toHaveCount(1);

  // Select both shapes: the second click is additive (Shift).
  await layerRow(page, 'Rectangle 1').click();
  await layerRow(page, 'Ellipse 2').click({ modifiers: ['Shift'] });
  await expect(layerRow(page, 'Rectangle 1')).toHaveAttribute('aria-pressed', 'true');
  await expect(layerRow(page, 'Ellipse 2')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Group', exact: true }).click();
  await expect(page.getByRole('status')).toBeVisible();
  const group = layerRow(page, 'Group 1');
  await expect(group).toHaveCount(1);
  await expect(group).toContainText('group');
  // The new group is selected and its children are listed under it.
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(layerRow(page, 'Rectangle 1')).toHaveCount(1);
  await expect(layerRow(page, 'Ellipse 2')).toHaveCount(1);

  // Save, reload and reopen: the group and both children come back from IndexedDB.
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('status')).toContainText('Saved "Grouped scene"');
  await reopenSaved(page, 'Grouped scene');
  await expect(layerRow(page, 'Group 1')).toHaveCount(1);
  await expect(layerRow(page, 'Rectangle 1')).toHaveCount(1);
  await expect(layerRow(page, 'Ellipse 2')).toHaveCount(1);

  // Ungroup the (still selected) group: the group row goes, the two shapes stay.
  await layerRow(page, 'Group 1').click();
  await page.getByRole('button', { name: 'Ungroup', exact: true }).click();
  await expect(layerRow(page, 'Group 1')).toHaveCount(0);
  await expect(layerRow(page, 'Rectangle 1')).toHaveCount(1);
  await expect(layerRow(page, 'Ellipse 2')).toHaveCount(1);

  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('status')).toContainText('Saved "Grouped scene"');
  await reopenSaved(page, 'Grouped scene');
  await expect(layerRow(page, 'Group 1')).toHaveCount(0);
  await expect(layerRow(page, 'Rectangle 1')).toHaveCount(1);
  await expect(layerRow(page, 'Ellipse 2')).toHaveCount(1);
});

test('scrubbing the timeline ruler moves the playhead, the time readout and the seek value together', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Saved scenes').selectOption({ label: 'Title card (sample)' });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Opened "Title card (sample)"');

  const ruler = page.getByTestId('ruler');
  const box = (await ruler.boundingBox())!;
  const duration = 10000;
  const msAtX = (x: number) => Math.round(Math.min(1, Math.max(0, (x - box.x) / box.width)) * duration);

  // Press at 50%: the readout and the seek slider both show the same time.
  const x1 = box.x + box.width * 0.5;
  await page.mouse.move(x1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByTestId('playhead-ms')).toHaveText(String(msAtX(x1)));
  await expect(page.getByLabel('Seek')).toHaveValue(String(msAtX(x1)));
  expect(Math.abs(msAtX(x1) - 5000)).toBeLessThanOrEqual(2);

  // Drag from 50% to 20%: the time follows the pointer during the drag and ends at the release point.
  const x2 = box.x + box.width * 0.2;
  await page.mouse.move(x1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(x2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId('playhead-ms')).toHaveText(String(msAtX(x2)));
  await expect(page.getByLabel('Seek')).toHaveValue(String(msAtX(x2)));
  expect(Math.abs(msAtX(x2) - 2000)).toBeLessThanOrEqual(2);
});
