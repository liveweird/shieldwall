import { expect, test, type Locator, type Page } from '@playwright/test';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';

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

  await installBattleClockCheckpoint(page);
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
  const directions = page.getByRole('region', { name: 'Flanking Trial route' });
  const x = page.getByLabel('Destination X');
  const z = page.getByLabel('Destination Z');
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });

  await expect(directions).toContainText('Opening · X -14.00, Z 12.00 m');
  await x.fill('-14');
  await z.fill('12');
  await move.click();
  await expect(lifecycle).toContainText('Move to X -14, Z 12');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await advanceBattleToTick(page, 321, '4×');
  await expect(detail(page, 'Group position')).toHaveText('X -14.00, Z 12.00 m');
  await expect(detail(page, 'Movement')).toHaveText('arrived');

  await approach.selectOption('sheltered');
  await expect(page).toHaveURL(/arena=flanking-trial.*approach=sheltered.*renderer=webgl/);
  await expect(page.getByText('Flanking Trial · Sheltered approach')).toBeVisible();
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await expect(detail(page, 'Group position')).toHaveText(openStart!);
  await expect(detail(page, 'Average stamina')).toHaveText(openStamina!);

  await expect(directions).toContainText('Opening · X 14.00, Z 12.00 m');
  await expect(directions).toContainText('Contact point · X 0.00, Z 12.00 m');
  await x.fill('14');
  await z.fill('12');
  await move.click();
  await expect(lifecycle).toContainText('Move to X 14, Z 12');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(metric(page, 'Battle tick')).toHaveText('0');

  await advanceBattleToTick(page, 364, '4×');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(detail(page, 'Group position')).toHaveText('X 14.00, Z 12.00 m');
  await expect(detail(page, 'Movement')).toHaveText('arrived');

  await x.fill('0');
  await z.fill('12');
  await move.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle).toContainText('Move to X 0, Z 12');
  await expect(metric(page, 'Battle tick')).toHaveText('364');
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
