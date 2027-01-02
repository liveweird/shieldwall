import { expect, test } from './battlefieldTest.js';
import { bridgeMapPoints, clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });

test('picks the raised bridge deck and descends the opposite ramp', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=raised-bridge&renderer=webgl');
  await expect(page.getByText('Raised Bridge · Bridge deck and shallow ford')).toBeVisible(timeout);
  const visual = page.locator('[data-walkable-platforms]');
  await expect(visual).toHaveAttribute('data-walkable-ramps', '2', timeout);
  await expect(visual).toHaveAttribute('data-walkable-meshes', '4', timeout);
  await expect(visual).toHaveAttribute('data-walkable-pickable-meshes', '1');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /^Go to the (bridge deck|north bank|south bank)$/ }),
  ).toHaveCount(0);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.screenshot({ path: testInfo.outputPath('raised-bridge-overlook.png') });
  await clickMapPoint(page, bridgeMapPoints.deck);
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform', timeout);
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '2.5', timeout);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('South ramp', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Bridge deck', timeout);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Inspect warrior').selectOption('reed-bridge-walker', timeout);
  await expect(detail(page, 'Footing')).toHaveText('Bridge deck');
  await expect(detail(page, 'Support elevation')).toHaveText('2.50 m');
  await expect(detail(page, 'Water depth')).toHaveCount(0);

  await clickMapPoint(page, bridgeMapPoints.farBank);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await canvas.screenshot({ path: testInfo.outputPath('raised-bridge-deck.png') });
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('North ramp', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await expectGroupPosition(page, -6, 12);
  expect(errors).toEqual([]);
});

test('routes the same ground order through the ford while keeping the bridge dry', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=raised-bridge&renderer=webgl');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-bridge-walker', timeout);
  await page.getByLabel('Inspect warrior').selectOption('reed-bridge-walker', timeout);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(async () => Number.parseFloat((await detail(page, 'Water depth').textContent()) ?? ''), {
      ...timeout,
      intervals: [100, 200],
    })
    .toBeGreaterThan(0.2);
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: testInfo.outputPath('raised-bridge-ford.png'),
  });
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expectGroupPosition(page, -6, 12);
  expect(errors).toEqual([]);
});

test('edits deck and far-bank stops while paused and crosses with one queued route', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=raised-bridge&renderer=webgl');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-bridge-walker', timeout);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();

  await clickMapPoint(page, bridgeMapPoints.deck);
  await expect(lifecycle).toContainText(/Queue waypoint .* · Bridge deck · reed-bridge-walker/);
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '2.5');
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(lifecycle).toContainText(/Queue waypoint .* · Ground · reed-bridge-walker/);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(route).toHaveAttribute('data-endpoint-surface', 'ground');
  await expect(tick).toHaveText('0');

  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Battlefield canvas is unavailable.');
  const [deckX, deckY] = bridgeMapPoints.deck;
  await page.mouse.move(bounds.x + bounds.width * deckX, bounds.y + bounds.height * deckY);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await clickMapPoint(page, bridgeMapPoints.deck);
  const removal = lifecycle.getByRole('listitem').filter({ hasText: 'Remove waypoint' });
  await expect(removal.getByText('accepted', { exact: true })).toBeVisible();
  await expect(route).toHaveAttribute('data-stop-count', '1');

  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(lifecycle.getByRole('listitem').first()).toContainText('Holding position');
  await clickMapPoint(page, bridgeMapPoints.deck);
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  const level = detail(page, 'Current level');
  await expect(level).toHaveText('South ramp', timeout);
  await expect(level).toHaveText('Bridge deck', timeout);
  await expect(level).toHaveText('North ramp', timeout);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(level).toHaveText('Ground');
  await expectGroupPosition(page, -6, 12);
});

test('takes a two-warrior rank across both bridge ramps with one order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=raised-bridge-company&renderer=webgl');
  await expect(page.getByText('Raised Bridge · Formation crossing')).toBeVisible(timeout);
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-bridge-company', timeout);
  await expect(detail(page, 'Preferred formation')).toContainText('2 files');

  await page.getByRole('button', { name: 'Preview route', exact: true }).click();
  const route = page.locator('[data-route-preview-scene]');
  await expect(route).toHaveAttribute('data-kind', 'single-file', timeout);
  await expect(route).toHaveAttribute('data-endpoint-surface', 'ground');
  await expect(route).toHaveAttribute('data-endpoint-x', '-6');
  await expect(route).toHaveAttribute('data-endpoint-z', '12');

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await clickMapPoint(page, bridgeMapPoints.farBank);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, timeout);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const level = detail(page, 'Current level');
  await expect(level).toContainText('South ramp', timeout);
  await expect(level).toContainText('Bridge deck', timeout);
  await expect(level).toContainText('North ramp', timeout);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(level).toHaveText('Ground');
  await expectGroupPosition(page, -6, 12);
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  const inspect = page.getByLabel('Inspect warrior');
  await inspect.selectOption('reed-bridge-walker');
  const walker = await detail(page, 'Selected warrior').textContent();
  await inspect.selectOption('reed-bridge-partner');
  const partner = await detail(page, 'Selected warrior').textContent();
  const members = [walker, partner]
    .map((position) => position?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/))
    .map((coordinates) => ({ x: Number(coordinates?.[1]), z: Number(coordinates?.[2]) }))
    .sort((a, b) => a.x - b.x);
  expect(Math.abs(members[0]!.x + 6.5)).toBeLessThan(0.2);
  expect(Math.abs(members[1]!.x + 5.5)).toBeLessThan(0.2);
  for (const { z } of members) expect(Math.abs(z - 12)).toBeLessThan(0.2);
  expect(errors).toEqual([]);
});
