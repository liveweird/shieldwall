import { expect, test } from '@playwright/test';

test('previews a terrain route without a command or tick and clears it with order state', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const routeStatus = page.getByRole('status').filter({ hasText: 'Terrain route estimate' });
  const renderedRoute = page.locator('.shieldwall-battlefield__route-preview');

  await expect(page.getByRole('button', { name: 'Preview route' })).toBeEnabled();
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-10');
  await page.getByRole('button', { name: 'Preview route' }).click();

  await expect(routeStatus).toContainText(/Formation-width route|Single-file corridor/);
  await expect(routeStatus).toContainText('Terrain only');
  await expect(renderedRoute).toHaveAttribute('data-kind', /formation|single-file/);
  await expect(renderedRoute).toHaveAttribute('data-endpoint-x', '0');
  await expect(renderedRoute).toHaveAttribute('data-endpoint-z', '-10');
  await expect(tick).toHaveText('0');
  await expect(lifecycle).toContainText('No commands submitted');

  await page.getByLabel('Destination Z').fill('-9');
  await expect(routeStatus).toHaveCount(0);
  await expect(renderedRoute).not.toHaveAttribute('data-kind');
  await page.getByRole('button', { name: 'Preview route' }).click();
  await page.getByRole('button', { name: 'Clear preview' }).click();
  await expect(routeStatus).toHaveCount(0);

  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(routeStatus).toBeVisible();
  await expect(tick).toHaveText('0');

  await page.getByLabel('Selected group').selectOption('reed-reserve');
  await expect(routeStatus).toHaveCount(0);
  await page.getByLabel('Selected group').selectOption('reed-line');
  await expect(routeStatus).toBeVisible();
  await expect(renderedRoute).toHaveAttribute('data-endpoint-z', '-9');

  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(routeStatus).toHaveCount(0);
  expect(errors).toEqual([]);
});
