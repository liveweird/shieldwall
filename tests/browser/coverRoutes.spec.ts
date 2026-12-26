import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

test('reopens the Cover Route Trial with each archer state and advances the real Worker', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=cover-route&archers=visible&renderer=webgl');
  await expect(
    page.getByText('Cover Route Trial · Reed archers visible to Hill at opening'),
  ).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', { timeout: 45_000 });

  const controls = page.getByRole('region', { name: 'Cover Route Trial controls' });
  const archers = controls.getByRole('combobox', { name: 'Reed archers at Hill opening' });
  await expect(archers).toHaveValue('visible');
  await expect(page.getByRole('link', { name: 'Restart Cover Route Trial' })).toHaveAttribute(
    'href',
    /arena=cover-route.*archers=visible.*renderer=webgl/,
  );

  await archers.selectOption('hidden');
  await expect(page).toHaveURL(/arena=cover-route.*archers=hidden.*renderer=webgl/);
  await expect(
    page.getByText('Cover Route Trial · Reed archers hidden from Hill at opening'),
  ).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', { timeout: 45_000 });

  await page
    .getByRole('region', { name: 'Cover Route Trial controls' })
    .getByRole('combobox', { name: 'Reed archers at Hill opening' })
    .selectOption('absent');
  await expect(page).toHaveURL(/arena=cover-route.*archers=absent.*renderer=webgl/);
  await expect(
    page.getByText('Cover Route Trial · Reed archers absent at Hill opening'),
  ).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(metric(page, 'Battle tick')).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(async () => Number(await metric(page, 'Battle tick').textContent()))
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
