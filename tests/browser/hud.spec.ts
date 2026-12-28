import { expect, test } from '@playwright/test';

test('keeps the battlefield and core orders in view and opens the scenario library on demand', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Game modes' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Play Skirmish/ })).toHaveAttribute(
    'href',
    '/?mode=command&arena=skirmish',
  );

  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  const field = page.getByLabel('Tactical battlefield', { exact: true });
  const engage = page.getByRole('button', { name: 'Engage nearby' });
  await expect(engage).toBeEnabled();
  await expect(engage).toBeInViewport();
  await expect(field).toBeInViewport({ ratio: 0.9 });
  const desktopField = (await field.boundingBox())!;
  expect(desktopField.width).toBeGreaterThan(1000);
  expect(desktopField.height).toBeGreaterThan(690);

  const scenarios = page.getByRole('button', { name: 'Scenarios' });
  const library = page.getByRole('dialog', { name: 'Choose a battlefield' });
  await expect(library).toHaveCount(0);
  await scenarios.click();
  await expect(library).toBeVisible();
  await expect(library.getByRole('link', { name: 'Reed Shoal passage' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(library).toHaveCount(0);
  await expect(scenarios).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('battle-hud-desktop.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(field).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByText('Display & sound', { exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Volume' })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('battle-hud-narrow.png') });
});
