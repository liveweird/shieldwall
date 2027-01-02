import { expect, type Page } from '@playwright/test';

export async function confirmGroundCharge(page: Page, destination: { x: number; z: number }) {
  await page.getByLabel('Destination X').fill(String(destination.x));
  await page.getByLabel('Destination Z').fill(String(destination.z));
  const charge = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Charge', exact: true });
  await charge.click();
  await expect(charge).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Confirm charge destination' }).click();
  await expect(charge).toHaveAttribute('aria-pressed', 'false');
}
