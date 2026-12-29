import { expect, test } from '@playwright/test';

const cases = [
  { layout: 'clear', channel: 'voice', receipt: 31 },
  { layout: 'rain', channel: 'courier', receipt: 178 },
  { layout: 'screen', channel: 'courier', receipt: 297 },
] as const;

for (const { layout, channel, receipt } of cases) {
  test(`uses ${channel} for the first CPU order in the ${layout} drill`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/?mode=command&arena=messenger-cpu&cpu-layout=${layout}&renderer=webgl`);
    const orders = page.getByRole('region', { name: 'CPU messenger orders' });
    await expect(orders.getByRole('combobox', { name: 'Order conditions' })).toHaveValue(layout);
    await expect(page.getByRole('button', { name: 'Issue move' })).toBeHidden();
    await page.getByRole('button', { name: '4×', exact: true }).click();
    const delivered = orders.locator(
      `[data-delivery-kind="${channel}"][data-delivery-status="delivered"][data-delivery-finished-tick="${receipt}"]`,
    );
    await expect(delivered).toBeVisible({ timeout: 45_000 });
    await expect(delivered).toContainText(`at tick ${receipt}`);
    if (layout === 'rain') {
      await expect(
        orders.locator('[data-delivery-kind="courier"][data-delivery-finished-tick="540"]'),
      ).toBeVisible({ timeout: 45_000 });
    } else if (layout === 'screen') {
      await expect(orders.locator('[data-courier-return-status]')).toBeVisible();
    }

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByLabel('View faction').selectOption('hill');
    await expect(delivered).toHaveCount(0);
  });
}
