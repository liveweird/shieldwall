import { expect, test } from '@playwright/test';

test('pans and turns the paused battlefield with keyboard focus', async ({ page }) => {
  await page.goto('/?mode=command&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const projection = page.locator('.shieldwall-battlefield__projection');
  const position = (axis: 'x' | 'z') => projection.getAttribute(`data-camera-${axis}`).then(Number);
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const destination = page.getByLabel('Destination X');
  await expect(page.getByRole('button', { name: 'Overlook' })).toBeEnabled({ timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-camera-z', /-\d/);
  await expect(tick).toHaveText('0');

  await destination.focus();
  const startingZ = await position('z');
  await page.keyboard.down('w');
  await page.waitForTimeout(150);
  await page.keyboard.up('w');
  expect(await position('z')).toBe(startingZ);

  await canvas.focus();
  await expect(canvas).toBeFocused();
  async function move(key: string, axis: 'x' | 'z', direction: number) {
    const start = await position(axis);
    await page.keyboard.down(key);
    await expect
      .poll(async () => ((await position(axis)) - start) * direction)
      .toBeGreaterThan(0.3);
    await page.keyboard.up(key);
  }

  await move('w', 'z', 1);
  await move('s', 'z', -1);
  await move('a', 'x', 1);
  await move('d', 'x', -1);
  await move('q', 'x', -1);
  await move('e', 'x', 1);

  await page.keyboard.down('w');
  await destination.focus();
  await canvas.focus();
  const afterBlur = await position('z');
  await page.waitForTimeout(150);
  expect(await position('z')).toBeCloseTo(afterBlur, 3);
  await page.keyboard.up('w');
  await expect(tick).toHaveText('0');
  await expect(page.getByRole('region', { name: 'Command lifecycle' })).toContainText(
    'No commands submitted',
  );
});
