import { expect, test, type Page } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

for (const { route, label } of [
  { route: 'firm', label: 'Take the firm ridge' },
  { route: 'mud', label: 'Wade through the mud' },
]) {
  test(`crosses Marsh Basin by the ${route} route`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?mode=command&arena=marsh-basin&renderer=webgl');
    await expect(page.getByText('Marsh Basin', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-marsh-line', timeout);
    const visual = page.locator('[data-arena-art="marsh"]');
    await expect(visual).toBeVisible(timeout);
    await expect
      .poll(async () => Number(await visual.getAttribute('data-terrain-water-triangles')))
      .toBeGreaterThan(0);
    await expect
      .poll(async () => Number(await visual.getAttribute('data-terrain-vegetation-meshes')))
      .toBeGreaterThan(0);
    await page.getByLabel('Inspect warrior').selectOption('reed-marsh-line-1');
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });

    if (route === 'firm') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('marsh-basin-overlook.png') });
    }

    await page.getByRole('button', { name: label, exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible(timeout);
    await page.getByRole('button', { name: '1×', exact: true }).click();
    const position = detail(page, 'Group position');
    await expect
      .poll(
        async () => {
          const current = (await position.textContent())?.match(/Z (-?[\d.]+) m/);
          return current ? Math.abs(Number(current[1])) < 2 : false;
        },
        { ...timeout, intervals: [100, 200] },
      )
      .toBe(true);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    if (route === 'firm') {
      await expect(detail(page, 'Water depth')).toHaveText('0.00 m', timeout);
    } else {
      const depth = Number.parseFloat((await detail(page, 'Water depth').textContent()) ?? '');
      expect(depth).toBeGreaterThan(0.2);
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('marsh-basin-wading.png') });
    }
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(position).toHaveText('X 0.00, Z 11.00 m', timeout);
    await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
    expect(errors).toEqual([]);
  });
}
