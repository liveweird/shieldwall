import { expect, test } from '@playwright/test';

for (const layout of ['relief', 'relief-blocked'] as const) {
  test(`keeps rank relief physical in the ${layout} drill`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(
      `/?mode=command&arena=formation-contact&contact-layout=${layout}&renderer=webgl`,
    );
    await expect(page.getByRole('combobox', { name: 'Frontage' })).toHaveValue(layout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-contact-line');
    const inspection = page.getByLabel('Inspect warrior');
    const details = page.getByRole('region', { name: 'Group and warrior details' });
    const wounded = details.locator('dd').filter({ hasText: 'reed-contact-1-1 · X' });
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    await inspection.selectOption('reed-contact-1-1');
    await expect(wounded).toContainText('Z 0.00 m');
    await page.getByRole('button', { name: 'Engage nearby' }).click();
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect
      .poll(async () => Number(await tick.textContent()), { timeout: 45_000 })
      .toBeGreaterThanOrEqual(240);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    if (layout === 'relief') {
      await expect(wounded).toContainText('Z -1.02 m');
    } else {
      await inspection.selectOption('reed-contact-2-1');
      await expect(details.locator('dd').filter({ hasText: 'reed-contact-2-1 · X' })).toContainText(
        'Z -1.02 m',
      );
    }
  });
}
