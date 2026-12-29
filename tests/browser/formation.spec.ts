import { expect, test, type Locator, type Page } from '@playwright/test';

interface GroundPoint {
  x: number;
  z: number;
}

function detail(page: Page, label: string): Locator {
  return page.getByText(label, { exact: true }).locator('..').locator('dd');
}

async function rosterPositions(page: Page): Promise<GroundPoint[]> {
  const rows = await page.locator('.command-preview__member-list label').allTextContents();
  return rows.map((row) => {
    const match = /X (-?\d+(?:\.\d+)?), Z (-?\d+(?:\.\d+)?) m/.exec(row);
    if (!match) throw new Error(`Roster row did not include a ground position: ${row}`);
    return { x: Number(match[1]), z: Number(match[2]) };
  });
}

function center(points: readonly GroundPoint[]): GroundPoint {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
  };
}

function expectVerticalLine(points: readonly GroundPoint[], expectedCenter: GroundPoint) {
  expect(new Set(points.map((point) => point.x.toFixed(2)))).toEqual(
    new Set([expectedCenter.x.toFixed(2)]),
  );
  expect(new Set(points.map((point) => point.z.toFixed(2))).size).toBe(points.length);
  expect(center(points).x).toBeCloseTo(expectedCenter.x, 2);
  expect(center(points).z).toBeCloseTo(expectedCenter.z, 2);
}

function rankWidths(points: readonly GroundPoint[]): number[] {
  const rows = new Map<number, number>();
  for (const point of points) rows.set(point.z, (rows.get(point.z) ?? 0) + 1);
  return [...rows].sort(([first], [second]) => second - first).map(([, width]) => width);
}

test('forms an authoritative column and rotated line through the real worker', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/?mode=command&renderer=webgl');

  const selectedGroup = page.getByLabel('Selected group');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fastForward = page.getByRole('button', { name: '4×', exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const movement = detail(page, 'Movement');
  const phase = detail(page, 'Formation phase');
  const preferredFormation = detail(page, 'Preferred formation');
  const activeIntent = detail(page, 'Active intent');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });

  await expect(selectedGroup).toHaveValue('reed-line', { timeout: 45_000 });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(tick).toHaveText('0');

  await page.getByText('Formation', { exact: true }).click();
  await expect(page.getByLabel('Files per rank')).toHaveAttribute('max', '8');
  await selectedGroup.selectOption('reed-reserve');
  await expect(page.getByLabel('Files per rank')).toHaveAttribute('max', '4');
  await expect(page.getByLabel('Files per rank')).toHaveValue('4');

  await page.getByText('Manage groups', { exact: true }).click();
  const originalPositions = await rosterPositions(page);
  const originalCenter = center(originalPositions);
  expect(originalCenter.x).toBeCloseTo(-5, 2);
  expect(originalCenter.z).toBeCloseTo(14, 2);

  const initialPreferredFormation = await preferredFormation.textContent();
  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await expect(page.getByLabel('Files per rank')).toHaveValue('1');
  await page.getByLabel('Facing (degrees)').fill('0');
  await page.getByRole('button', { name: 'Form formation' }).click();

  const latestLifecycle = lifecycle.locator('li').first();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('Form 1 file facing 0° · reed-reserve r1');
  await expect(preferredFormation).toHaveText(initialPreferredFormation!);
  await expect(tick).toHaveText('0');
  expect(await rosterPositions(page)).toEqual(originalPositions);

  await fastForward.click();
  await expect(latestLifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(phase).toHaveText('reforming');
  await expect(movement).toHaveText('moving');
  await expect(movement).toHaveText('arrived', { timeout: 45_000 });
  await expect(preferredFormation).toHaveText('1 file · facing 0°');
  await expect(activeIntent).toHaveText('Form 1 file facing 0°');
  const columnPositions = await rosterPositions(page);
  expectVerticalLine(columnPositions, originalCenter);

  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const columnTick = await tick.textContent();
  await page.waitForTimeout(200);
  await expect(tick).toHaveText(columnTick!);

  await page.getByRole('button', { name: 'Line', exact: true }).click();
  await expect(page.getByLabel('Files per rank')).toHaveValue('4');
  await page.getByLabel('Facing (degrees)').fill('90');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('Form 4 files facing 90° · reed-reserve r1');
  await expect(preferredFormation).toHaveText('1 file · facing 0°');
  await expect(tick).toHaveText(columnTick!);
  expect(await rosterPositions(page)).toEqual(columnPositions);

  await fastForward.click();
  await expect(latestLifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(movement).toHaveText('arrived', { timeout: 45_000 });
  await expect(preferredFormation).toHaveText('4 files · facing 90°');
  await expect(activeIntent).toHaveText('Form 4 files facing 90°');
  expectVerticalLine(await rosterPositions(page), originalCenter);

  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const lineTick = await tick.textContent();
  await page.waitForTimeout(200);
  await expect(tick).toHaveText(lineTick!);

  const facingInput = page.getByLabel('Facing (degrees)');
  const formButton = page.getByRole('button', { name: 'Form formation' });
  await facingInput.fill('360.001');
  await expect(formButton).toBeDisabled();
  await facingInput.fill('12.3456');
  await formButton.click();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('facing 12.346°');
  await facingInput.fill('360');
  await formButton.click();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('facing 0°');
  await expect(lifecycle.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(tick).toHaveText(lineTick!);
  expect(errors).toEqual([]);
});

test('forms the requested rows and a centered wedge through the real worker', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&renderer=webgl');
  const movement = detail(page, 'Movement');
  const preferred = detail(page, 'Preferred formation');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fastForward = page.getByRole('button', { name: '4×', exact: true });
  const form = page.getByRole('button', { name: 'Form formation' });
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-line', { timeout: 45_000 });
  await page.getByText('Formation', { exact: true }).click();
  await page.getByText('Manage groups', { exact: true }).click();
  const original = await rosterPositions(page);
  expect(original).toHaveLength(8);

  await page.getByLabel('Rows', { exact: true }).fill('5');
  await page.getByLabel('Facing (degrees)').fill('0');
  await expect(page.getByLabel('Files per rank')).toHaveValue('2');
  await form.click();
  await expect(tick).toHaveText('0');
  expect(await rosterPositions(page)).toEqual(original);
  await fastForward.click();
  await expect(preferred).toHaveText('5 rows · facing 0°');
  await expect(movement).toHaveText('arrived', { timeout: 45_000 });
  expect(rankWidths(await rosterPositions(page))).toEqual([2, 2, 2, 1, 1]);

  await pause.click();
  await page.getByRole('button', { name: 'Wedge', exact: true }).click();
  await expect(page.getByLabel('Rows', { exact: true })).toHaveValue('3');
  await form.click();
  await fastForward.click();
  await expect(preferred).toHaveText('Wedge · 3 rows · facing 0°');
  await expect(movement).toHaveText('arrived', { timeout: 45_000 });
  const wedge = await rosterPositions(page);
  expect(rankWidths(wedge)).toEqual([1, 3, 4]);
  expect(Math.abs(center(wedge).x - center(original).x)).toBeLessThan(0.01);
  expect(Math.abs(center(wedge).z - center(original).z)).toBeLessThan(0.01);

  await pause.click();
  await page.getByRole('button', { name: 'Focus group' }).click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical camera did not produce a canvas.');
  const anchor = { x: bounds.x + bounds.width / 2 + 38, y: bounds.y + bounds.height / 2 + 42 };
  await page.keyboard.down('Control');
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(anchor.x + 42, anchor.y - 20, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Control');
  const latest = page.getByRole('region', { name: 'Command lifecycle' }).locator('li').first();
  await expect(latest).toContainText('face');
  await expect(latest.getByText('accepted', { exact: true })).toBeVisible();
  const heading = (await latest.textContent())?.match(/face ([\d.]+)° on arrival/)?.[1];
  if (!heading) throw new Error('The directed move has no facing.');
  await fastForward.click();
  await expect(preferred).toHaveText(`Wedge · 3 rows · facing ${heading}°`, { timeout: 45_000 });
  await expect(page.getByLabel('Facing (degrees)')).toHaveValue(heading);
});
