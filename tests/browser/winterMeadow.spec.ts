import { expect, test, type Locator, type Page } from '@playwright/test';

const WINTER_MARCH_GROUP_ID = 'reed-winter-line';
const WINTER_MARCH_DESTINATION = { x: -4, z: -7 };

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

function condition(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

async function routeCost(page: Page): Promise<number> {
  await page.getByRole('button', { name: 'Preview route' }).click();
  const status = page.locator('.command-preview__route-status');
  await expect(status).toContainText('Travel cost');
  const match = (await status.textContent())?.match(/Travel cost ([\d.]+)/);
  if (!match) throw new Error('Missing Winter Meadow route cost');
  return Number(match[1]);
}

async function marchToDestination(page: Page): Promise<number> {
  await expect(page.getByLabel('Selected group')).toHaveValue(WINTER_MARCH_GROUP_ID, {
    timeout: 45_000,
  });
  await expect(page.getByLabel('Destination X')).toHaveValue(String(WINTER_MARCH_DESTINATION.x));
  await expect(page.getByLabel('Destination Z')).toHaveValue(String(WINTER_MARCH_DESTINATION.z));
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = condition(page, 'Movement');
  await expect(movement).toHaveText('arrived', { timeout: 90_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByLabel('Files per rank')).toHaveValue('4');
  return Number(await metric(page, 'Battle tick').textContent());
}

async function pauseWhenText(locator: Locator, text: string) {
  await locator.evaluate((value, expected) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const stop = () => {
      if (value.textContent?.trim() !== expected) return false;
      pause.click();
      return true;
    };
    if (stop()) return;
    const observer = new MutationObserver(() => {
      if (!stop()) return;
      observer.disconnect();
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });
  }, text);
}

test('compares dry and settled-snow footing through the normal march controls', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=winter-meadow&renderer=webgl');
  const layout = page.getByRole('combobox', { name: 'Winter conditions' });
  const visual = page.locator('[data-snow-cover]');
  await expect(page.getByText('Winter Meadow · Dry meadow')).toBeVisible();
  await expect(layout).toHaveValue('dry');
  await expect(condition(page, 'Snow depth')).toHaveText('0.0 mm');
  await expect(visual).toHaveAttribute('data-snow-cover', '0', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-snowflakes', '0');
  const dryCost = await routeCost(page);
  const dryArrivalTick = await marchToDestination(page);

  await layout.selectOption('snow');
  await expect(page).toHaveURL(/winter-layout=snow/);
  await expect(page.getByText('Winter Meadow · Settled snow')).toBeVisible();
  await expect(condition(page, 'Snow depth')).toHaveText('20.0 mm');
  await expect(visual).toHaveAttribute('data-snow-cover', '1', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-terrain-snow-cover', '1');
  await expect(visual).toHaveAttribute('data-snowflakes', '0');
  const snowCost = await routeCost(page);
  const snowArrivalTick = await marchToDestination(page);

  expect(snowCost).toBeGreaterThan(dryCost);
  expect(snowArrivalTick).toBeGreaterThan(dryArrivalTick);
  expect(errors).toEqual([]);
});

test('freezes observed snowfall, fog and contacts while reduced effects preserves winter cover', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=winter-meadow&winter-layout=falling&renderer=webgl');
  await expect(page.getByText('Winter Meadow · Falling snow')).toBeVisible();
  const visual = page.locator('[data-snowflakes]');
  const snowfall = condition(page, 'Snowfall');
  const tick = metric(page, 'Battle tick');
  await expect(visual).toHaveAttribute('data-snow-cover', '1', { timeout: 45_000 });
  await page.getByRole('button', { name: 'Issue move' }).click();
  await pauseWhenText(snowfall, '60.0 mm/h');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 45_000 },
  );
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThanOrEqual(120);
  const frozenTick = (await tick.textContent())!;
  // The pause acknowledgment can reach the UI before the final scene projection.
  await expect(page.locator('[data-pose-tick]')).toHaveAttribute('data-pose-tick', frozenTick);
  await expect
    .poll(async () => Number(await visual.getAttribute('data-snowflakes')))
    .toBeGreaterThan(0);
  await expect(metric(page, 'Visible enemies')).toHaveText('1');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('1');
  await expect(visual).toHaveAttribute('data-enemy-meshes', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-enemy-shadow-casters', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-pickable-contacts', '0');
  const visibleEnemyMeshes = await visual.getAttribute('data-enemy-meshes');

  const frozenPhase = await visual.getAttribute('data-snow-phase');
  await page.waitForTimeout(400);
  await expect(tick).toHaveText(frozenTick);
  await expect(visual).toHaveAttribute('data-snow-phase', frozenPhase!);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect
    .poll(async () => Number(await visual.getAttribute('data-fog-end-meters')))
    .toBeGreaterThan(36);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect.poll(async () => Number(await visual.getAttribute('data-fog-end-meters'))).toBe(36);
  const closeFog = await visual.getAttribute('data-fog-end-meters');
  await page.getByText('Display & sound', { exact: true }).click();
  await page.getByRole('button', { name: 'Reduced effects' }).click();
  await expect(visual).toHaveAttribute('data-snowflakes', '0');
  await expect(visual).toHaveAttribute('data-snow-phase', '0');
  await expect(visual).toHaveAttribute('data-snow-cover', '1');
  await expect(visual).toHaveAttribute('data-terrain-snow-cover', '1');
  await expect(visual).toHaveAttribute('data-fog-end-meters', closeFog!);
  await expect(visual).toHaveAttribute('data-enemy-meshes', visibleEnemyMeshes!);
  expect(errors).toEqual([]);
});
