import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

test('shows Cliff Hamlet at both camera scales and orders the line up the path', async ({
  page,
}) => {
  // Both full canvas captures run through the software renderer in CI.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=cliff-hamlet&renderer=webgl');
  await expect(page.getByText('Cliff Hamlet', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(page.getByRole('link', { name: 'Restart Cliff Hamlet' })).toHaveAttribute(
    'href',
    /arena=cliff-hamlet.*renderer=webgl/,
  );
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');

  const art = page.locator('[data-arena-art="cliff-hamlet"]');
  const selected = page.locator('output[data-entity-id="reed-wall-1"]');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const visibleEnemies = metric(page, 'Visible enemies');
  await expect(art).toBeVisible({ timeout: 45_000 });
  await expect(selected).toHaveAttribute('data-weapon-kind', 'spear');
  const startingContacts = await visibleEnemies.textContent();
  expect(Number(startingContacts)).toBeLessThan(12);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(selected).toHaveAttribute('data-warrior-detail', 'low');
  const overviewY = Number(await selected.getAttribute('data-camera-y'));
  await canvas.screenshot({ path: test.info().outputPath('cliff-hamlet-overlook.png') });

  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(selected).toHaveAttribute('data-warrior-detail', 'high');
  expect(Number(await selected.getAttribute('data-camera-y'))).toBeLessThan(overviewY);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await expect(visibleEnemies).toHaveText(startingContacts!);
  await canvas.screenshot({ path: test.info().outputPath('cliff-hamlet-approach.png') });

  await expect(page.getByRole('region', { name: 'Cliff Hamlet route' })).toContainText(
    'Courtyard · X 0.00, Z 10.00 m',
  );
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('10');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle).toContainText('Move to X 0, Z 10');
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('compressing', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(errors).toEqual([]);
});
