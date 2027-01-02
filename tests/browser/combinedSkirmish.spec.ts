import { expect, test } from '@playwright/test';

test('coordinates mounted, draft, and dog-supported units in one skirmish', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  await expect(page.getByText('M5 combined skirmish · 24 actors · CPU opponent')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Mixed population' })).toHaveValue('24');

  const group = page.getByRole('combobox', { name: 'Selected group' });
  await expect(group).toBeEnabled({ timeout: 45_000 });

  await group.selectOption('reed-rider');
  const mountStatus = page.locator('[data-mount-phase]');
  await expect(page.getByRole('button', { name: 'Mount horse' })).toBeEnabled();
  await page.getByRole('button', { name: 'Mount horse' }).click();

  await group.selectOption('reed-cart-team');
  await expect(page.getByRole('button', { name: 'Harness horse' })).toBeEnabled();
  await page.getByRole('button', { name: 'Harness horse' }).click();

  await group.selectOption('reed-handler');
  const dogStatus = page.getByRole('status', { name: 'War dog status' });
  const inspectAnimal = page.getByRole('combobox', { name: 'Inspect animal' });
  await expect(dogStatus).toHaveAttribute('data-war-dog-mode', 'following');
  await inspectAnimal.selectOption('reed-war-dog-1');
  await page.getByRole('button', { name: 'Release dog' }).click();

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(dogStatus).toHaveAttribute('data-war-dog-mode', 'released');
  await group.selectOption('reed-rider');
  await expect.poll(() => mountStatus.getAttribute('data-mount-phase')).toBe('mounted');

  await group.selectOption('reed-cart-team');
  const cartHarness = page.getByRole('status', { name: 'Draft harness status' });
  await expect.poll(() => cartHarness.getAttribute('data-harness-phase')).toBe('harnessed');
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption('reed-cart-horse');
  await page.getByLabel('Destination X').fill('-14');
  await page.getByLabel('Destination Z').fill('-10');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Observed animal status' })).toHaveAttribute(
    'data-animal-activity',
    'pulling',
  );
  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unharness' })).toBeEnabled();
  await page.getByRole('button', { name: 'Unharness' }).click();
  await expect.poll(() => cartHarness.getAttribute('data-harness-phase')).toBe('separate');

  await expect(inspectAnimal.locator('option[value="hill-carriage-horse"]')).toHaveCount(1);
  await inspectAnimal.selectOption('hill-carriage-horse');

  await page.getByRole('button', { name: 'Overlook' }).click();
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('combined-overview.png') });

  await page.getByText('Display & sound', { exact: true }).click();
  const shadowToggle = page.getByRole('button', { name: 'Simpler distant shadows' });
  await expect(shadowToggle).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('combobox', { name: 'Mixed population' }).selectOption('200');
  await expect(page.getByText('M5 combined skirmish · 200 actors · CPU opponent')).toBeVisible();
  await page.getByText('Display & sound', { exact: true }).click();
  await expect(shadowToggle).toHaveAttribute('aria-pressed', 'true');
  await shadowToggle.click();
  await expect(shadowToggle).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
