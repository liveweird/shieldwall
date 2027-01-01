import { expect, test, type Page } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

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
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  await battlefield.scrollIntoViewIfNeeded();
  const bounds = await battlefield.boundingBox();
  if (!bounds) throw new Error('Raised bridge canvas is unavailable.');
  await expect(visual).toHaveAttribute('data-raised-x-ratio', /[0-9]/, timeout);
  const x = Number(await visual.getAttribute('data-raised-x-ratio'));
  const y = Number(await visual.getAttribute('data-raised-y-ratio'));
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.screenshot({ path: testInfo.outputPath('raised-bridge-overlook.png') });
  await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y, {
    button: 'right',
  });
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform', timeout);
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '2.5', timeout);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('South ramp', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Bridge deck', timeout);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Inspect warrior').selectOption('reed-bridge-walker', timeout);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(detail(page, 'Footing')).toHaveText('Bridge deck');
  await expect(detail(page, 'Support elevation')).toHaveText('2.50 m');
  await expect(detail(page, 'Water depth')).toHaveCount(0);
  await canvas.screenshot({ path: testInfo.outputPath('raised-bridge-deck.png') });

  await page.getByRole('button', { name: 'Go to the north bank', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('North ramp', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await expect(detail(page, 'Group position')).toHaveText('X -6.00, Z 12.00 m · Y 0.00 m');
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
  await page.getByRole('button', { name: 'Go to the north bank', exact: true }).click();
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
  await expect(detail(page, 'Group position')).toHaveText('X -6.00, Z 12.00 m · Y 0.00 m');
  expect(errors).toEqual([]);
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

  await page.getByRole('button', { name: 'Go to the north bank', exact: true }).click();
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
  await expect(detail(page, 'Group position')).toHaveText('X -6.00, Z 12.00 m · Y 0.00 m');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  const inspect = page.getByLabel('Inspect warrior');
  await inspect.selectOption('reed-bridge-walker');
  const walker = await detail(page, 'Selected warrior').textContent();
  await inspect.selectOption('reed-bridge-partner');
  const partner = await detail(page, 'Selected warrior').textContent();
  expect(
    [
      walker?.match(/X (-[\d.]+), Z 12\.00 m/)?.[1],
      partner?.match(/X (-[\d.]+), Z 12\.00 m/)?.[1],
    ].sort(),
  ).toEqual(['-5.50', '-6.50']);
  expect(errors).toEqual([]);
});
