import { expect, type Page } from '@playwright/test';

export async function completeFerryTransfer(
  page: Page,
  action: 'Board ferry' | 'Load cargo',
  vesselId: string,
): Promise<void> {
  const control = page.getByRole('button', { name: action, exact: true });
  await control.click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  if (action === 'Board ferry') {
    await expect(page.getByRole('status', { name: 'Ferry transfer status' })).toHaveAttribute(
      'data-transfer-phase',
      'aboard',
    );
  } else {
    await expect(page.getByRole('status', { name: 'Ferry cargo status' })).toHaveAttribute(
      'data-cargo-location',
      `aboard:${vesselId}`,
    );
  }
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}
