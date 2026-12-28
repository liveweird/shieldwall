import { expect, test, type Page } from '@playwright/test';

async function mountAndPreview(page: Page): Promise<{ cost: number; waypoints: number }> {
  const group = page.getByLabel('Selected group');
  const phase = page.locator('[data-mount-phase]');
  await group.selectOption('reed-rider');
  await page.getByRole('button', { name: 'Mount horse' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(phase).toHaveAttribute('data-mount-phase', 'mounted');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Formation-width route', { exact: true })).toBeVisible();

  const status = page.locator('.command-preview__route-status');
  const text = await status.innerText();
  const match = /Travel cost ([\d.]+) dry-ground equivalent metres/.exec(text);
  expect(match).not.toBeNull();
  const route = page.locator('[data-route-preview-scene]');
  await expect(route).toHaveAttribute('data-endpoint-z', '-10');
  return {
    cost: Number(match![1]),
    waypoints: Number(await route.getAttribute('data-waypoint-count')),
  };
}

test('previews current cost and commits the strong-current ford detour', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=mounted-ford&renderer=webgl');
  await expect(page.getByText('Mounted ford · Crossing drill')).toBeVisible();
  const still = await mountAndPreview(page);

  await page.goto('/?mode=command&arena=mounted-ford&current=moderate&renderer=webgl');
  await expect(page.getByText('Mounted ford · Moderate cross-current')).toBeVisible();
  await expect(page.getByLabel('River current')).toHaveValue('moderate');
  const moderate = await mountAndPreview(page);
  expect(moderate.cost).toBeGreaterThan(still.cost);
  expect(moderate.waypoints).toBe(still.waypoints);

  await page.goto('/?mode=command&arena=mounted-ford&current=strong&renderer=webgl');
  await expect(page.getByText('Mounted ford · Strong cross-current')).toBeVisible();
  await expect(page.getByLabel('River current')).toHaveValue('strong');
  const strong = await mountAndPreview(page);
  expect(strong.cost).toBeGreaterThan(moderate.cost);
  expect(strong.waypoints).toBeGreaterThan(moderate.waypoints);

  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 75_000 });
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  expect(errors).toEqual([]);
});
