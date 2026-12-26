import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

function detail(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

test('switches matched approaches and submits opening and contact moves through the real Worker', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=flanking-trial&approach=open&renderer=webgl');
  await expect(page.getByText('Flanking Trial · Open approach')).toBeVisible();
  const approach = page.getByRole('combobox', { name: 'Opening approach' });
  await expect(approach).toHaveValue('open');
  await expect(page.getByRole('link', { name: 'Restart Flanking Trial' })).toHaveAttribute(
    'href',
    /arena=flanking-trial.*approach=open.*renderer=webgl/,
  );

  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  const openStart = await detail(page, 'Group position').textContent();
  const openStamina = await detail(page, 'Average stamina').textContent();

  await approach.selectOption('sheltered');
  await expect(page).toHaveURL(/arena=flanking-trial.*approach=sheltered.*renderer=webgl/);
  await expect(page.getByText('Flanking Trial · Sheltered approach')).toBeVisible();
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await expect(detail(page, 'Group position')).toHaveText(openStart!);
  await expect(detail(page, 'Average stamina')).toHaveText(openStamina!);

  const opening = page.getByRole('button', { name: 'Issue sheltered opening order' });
  const openingHelp = (await page.locator('#flanking-opening-help').textContent()) ?? '';
  const coordinates = openingHelp.match(
    /approach to X (-?\d+(?:\.\d+)?), Z (-?\d+(?:\.\d+)?).*contact point at X (-?\d+(?:\.\d+)?), Z (-?\d+(?:\.\d+)?)/,
  );
  expect(coordinates, 'Flanking help should expose both route destinations').not.toBeNull();
  const [, waypointX, waypointZ, contactX, contactZ] = coordinates!;
  await expect(opening).toHaveAccessibleDescription(new RegExp(`X ${waypointX}, Z ${waypointZ}`));
  await opening.click();
  await expect(page.getByLabel('Destination X')).toHaveValue(waypointX!);
  await expect(page.getByLabel('Destination Z')).toHaveValue(waypointZ!);

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(metric(page, 'Battle tick')).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => detail(page, 'Group position').textContent()).not.toBe(openStart);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByLabel('Destination X').fill(contactX!);
  await page.getByLabel('Destination Z').fill(contactZ!);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true }).first()).toBeVisible();
  await expect(lifecycle).toContainText(`Move to X ${Number(contactX)}, Z ${Number(contactZ)}`);
  expect(errors).toEqual([]);
});

test('renders the trial through observed terrain while camera scale leaves paused sight unchanged', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=flanking-trial&approach=sheltered&renderer=webgl');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', { timeout: 45_000 });
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');

  const visual = page.locator('[data-terrain-ground-vertices]');
  await expect(visual).toBeVisible({ timeout: 45_000 });
  await expect
    .poll(async () => Number(await visual.getAttribute('data-terrain-ground-vertices')))
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number(await visual.getAttribute('data-fog-end-meters')))
    .toBeGreaterThan(0);

  const tick = metric(page, 'Battle tick');
  const frozenTick = await tick.textContent();
  const visibleEnemies = await metric(page, 'Visible enemies').textContent();
  const visibleEnemyCount = Number(visibleEnemies);
  await expect(visual).toHaveText(`Visible warriors: ${12 + visibleEnemyCount}`);
  const projection = page.locator('output[data-entity-id="reed-wall-1"][data-camera-y]');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-camera-y', /\d/);
  const overviewY = Number(await projection.getAttribute('data-camera-y'));
  const overviewFog = await visual.getAttribute('data-fog-end-meters');
  await canvas.screenshot({ path: test.info().outputPath('flanking-overview.png') });

  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(overviewY);
  await expect(visual).toHaveAttribute('data-fog-end-meters', overviewFog!);
  await expect(tick).toHaveText(frozenTick!);
  await expect(metric(page, 'Visible enemies')).toHaveText(visibleEnemies!);
  await expect(visual).toHaveText(`Visible warriors: ${12 + visibleEnemyCount}`);
  await canvas.screenshot({ path: test.info().outputPath('flanking-close.png') });
  expect(errors).toEqual([]);
});
