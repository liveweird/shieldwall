import { expect, test, type Page } from '@playwright/test';

const deliveryStatus = (page: Page) => page.getByRole('status', { name: 'Water delivery status' });

async function moveSelectedGroup(page: Page, x: string, z: string) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('presents the scripted balanced water delivery through the Worker', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=water-delivery&water-delivery-layout=wide&renderer=webgl');
  await expect(page.getByText('Nile water delivery · Wide gate')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Delivery layout' })).toHaveValue('wide');
  const status = deliveryStatus(page);
  await expect(status).toHaveAttribute('data-camel-visibility', 'visible', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-camel-posture', 'standing');
  await expect(status).toHaveAttribute('data-camel-loaded', 'false');
  await expect(status).toHaveAttribute('data-ground-pack-z', '-9.5');

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-camel-loaded', 'true', { timeout: 60_000 });
  await expect(status).toContainText('80 kg pair loaded');
  await expect(status).toHaveAttribute('data-camel-loaded', 'false', { timeout: 60_000 });
  await expect(status).toHaveAttribute('data-ground-pack-z', '9.5');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('canvas').screenshot({ path: test.info().outputPath('water-delivered.png') });
  expect(errors).toEqual([]);
});

test('keeps the water pair loaded until the occupied receiving bay clears', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(
    '/?mode=command&arena=water-delivery&water-delivery-layout=occupied&renderer=webgl',
  );
  await expect(page.getByText('Nile water delivery · Occupied receiving yard')).toBeVisible();
  const status = deliveryStatus(page);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-camel-loaded', 'true', { timeout: 60_000 });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(800);
  await expect(status).toHaveAttribute('data-camel-loaded', 'true');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await page.getByLabel('Selected group').selectOption('reed-water-yard-guard');
  await moveSelectedGroup(page, '8', '10');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-camel-loaded', 'false', { timeout: 60_000 });
  await expect(status).toHaveAttribute('data-ground-pack-z', '9.5');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(errors).toEqual([]);
});
