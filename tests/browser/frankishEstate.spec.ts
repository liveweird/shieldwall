import { expect, test, type Page } from '@playwright/test';
import { trackWarriorMeshResources, visibleWarriorMeshes } from './warriorMeshes.js';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

test('presents the observed Frankish retinues and estate through the real Worker', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const warriorAssets = new Set<string>();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/assets\/(?:warrior-|(?:green|red)-(?:pike|sword|bow))[^/]*\.glb$/u.test(path))
      warriorAssets.add(path);
  });

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/?mode=command&arena=frankish-estate&renderer=webgl');
  await expect(page.getByText('Frankish Estate · Reed retinue versus Hill retinue')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart Frankish Estate' })).toHaveAttribute(
    'href',
    /arena=frankish-estate.*renderer=webgl/,
  );

  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(groups.locator('option[value="reed-wall"]')).toContainText('Reed retinue · wall');
  await expect(groups.locator('option[value="reed-reserve"]')).toContainText(
    'Reed retinue · reserve',
  );
  await expect(groups.locator('option[value^="hill-"]')).toHaveCount(0);
  await expect(page.getByLabel('Frankish Estate forces')).toContainText('Hill retinue');

  const visualStatus = page.locator('.shieldwall-battlefield__status');
  await expect(visualStatus).toHaveAttribute('data-arena-art', 'frankish-estate', {
    timeout: 45_000,
  });
  await expect(visualStatus).toHaveAttribute('data-estate-buildings', '3');
  await expect(visualStatus).toHaveAttribute('data-warrior-culture', 'frankish');

  const visibleEnemies = Number(await metric(page, 'Visible enemies').textContent());
  expect(visibleEnemies).toBeLessThan(12);
  await expect(page.getByLabel('Inspect warrior').locator('option[value^="hill-"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  await expect(page.getByText('Frankish spear', { exact: true })).toBeVisible();
  const spearman = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
  await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-3');
  await expect(page.getByText('Retinue leader · reed-wall-3')).toBeVisible();
  await expect(page.getByText('Carolingian sword', { exact: true })).toBeVisible();
  await expect(page.getByText('Frankish round shield', { exact: true })).toBeVisible();
  const projection = page.locator('output[data-entity-id="reed-wall-3"]');
  await expect(projection).toHaveAttribute('data-weapon-kind', 'sword');

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-sword');
  await canvas.screenshot({ path: test.info().outputPath('frankish-estate-overlook.png') });
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-sword');
  await page.getByLabel('Warrior angle').selectOption('three-quarter');
  await canvas.screenshot({ path: test.info().outputPath('frankish-retinue-leader.png') });
  await page.getByLabel('Warrior angle').selectOption('face');
  await canvas.screenshot({ path: test.info().outputPath('frankish-face.png') });
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();

  await page.getByLabel('Destination X').fill('-6');
  await page.getByLabel('Destination Z').fill('3');
  await page.getByRole('button', { name: 'Issue move' }).click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(metric(page, 'Battle tick')).not.toHaveText('0');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  expect(errors).toEqual([]);
  expect([...warriorAssets]).toEqual(
    expect.arrayContaining([
      '/assets/green-pike-low.glb',
      '/assets/green-sword-low.glb',
      '/assets/green-sword.glb',
      '/assets/red-pike-low.glb',
    ]),
  );
  expect([...warriorAssets].filter((path) => path.startsWith('/assets/warrior-'))).toEqual([]);
});

test('commands Frankish archers and restarts the matched CPU comparison', async ({ page }) => {
  test.setTimeout(180_000);
  await trackWarriorMeshResources(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=frankish-archers&renderer=webgl');

  const doctrine = page.getByLabel('Hill CPU doctrine');
  const groups = page.getByLabel('Selected group');
  const visual = page.locator('.shieldwall-battlefield__status');
  await expect(visual).toHaveAttribute('data-arena-art', 'frankish-estate', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-warrior-culture', 'frankish');
  await expect(doctrine).toHaveValue('bow-support');
  await expect(groups.locator('option[value="reed-reserve"]')).toContainText(
    'Reed retinue · archers',
  );
  await groups.selectOption('reed-reserve');
  await page.getByLabel('Inspect warrior').selectOption('reed-reserve-1');
  const detail = (name: string) =>
    page.getByText(name, { exact: true }).locator('..').locator('dd');
  await expect(detail('Bow')).toContainText('Carolingian');
  await expect(detail('Arrows remaining')).toHaveText('12');
  await expect(metric(page, 'Group arrows remaining')).toHaveText('36');
  const archer = page.locator('output[data-entity-id="reed-reserve-1"]');
  const handheldGear = () =>
    visibleWarriorMeshes(page, 'reed-reserve-1', ['Bow', 'Spear', 'Shield']);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await expect.poll(handheldGear).toEqual(['Spear', 'Shield']);
  await page.getByRole('button', { name: 'Shoot visible targets', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail('Weapon mode')).toHaveText('bow');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'high');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await expect(archer).toHaveAttribute('data-weapon-kind', 'bow');
  await expect.poll(handheldGear).toEqual(['Bow']);

  await page.getByRole('button', { name: 'Engage nearby', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail('Weapon mode')).toHaveText('melee');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await expect(archer).toHaveAttribute('data-weapon-kind', 'spear');
  await expect.poll(handheldGear).toEqual(['Spear', 'Shield']);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
  await doctrine.selectOption('shared');
  await expect(page).toHaveURL(/arena=frankish-archers.*doctrine=shared/, { timeout: 60_000 });
  await expect(page).toHaveURL(/renderer=webgl/);
  await expect(doctrine).toHaveValue('shared');
  const restart = page.getByRole('link', { name: 'Restart Frankish Estate Archers' });
  await expect(restart).toHaveAttribute('href', /doctrine=shared/);
  await groups.selectOption('reed-reserve');
  await expect(metric(page, 'Group arrows remaining')).toHaveText('36');
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  expect(errors).toEqual([]);
});
