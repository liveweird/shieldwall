import { expect, test } from '@playwright/test';

test('plays the condition drill through fatigue, rest and persistent wounds', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  await expect(page.getByText('Condition drill · 12 versus 12', { exact: true })).toBeVisible();
  await expect(page.getByText('Visible warriors: 24', { exact: true })).toBeVisible({
    timeout: 45_000,
  });

  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const projection = page.locator('.shieldwall-battlefield__projection');
  const stamina = page.getByText('Stamina', { exact: true }).locator('..').locator('dd');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const activeIntent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  const wound = page.getByText('left leg · cut · 55.0% severity', { exact: true });
  const readStamina = async () => Number((await stamina.textContent())?.replace('%', ''));

  await group.selectOption('reed-reserve');
  await expect(
    page.getByText('Average stamina', { exact: true }).locator('..').locator('dd'),
  ).toHaveText('60.0%');
  await expect(page.getByText('Wounded', { exact: true }).locator('..').locator('dd')).toHaveText(
    '2',
  );

  await inspect.selectOption('reed-11');
  await expect(page.getByText('Norse sword', { exact: true })).toBeVisible();
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-11');
  await expect(projection).toHaveAttribute('data-weapon-kind', 'sword');

  await inspect.selectOption('reed-9');
  await expect(page.getByText('Norse spear', { exact: true })).toBeVisible();
  await expect(wound).toBeVisible();
  const initialStamina = await readStamina();
  expect(initialStamina).toBe(58);
  const pausedTick = await tick.textContent();
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(pausedTick!);
  await expect(stamina).toHaveText(`${initialStamina.toFixed(1)}%`);

  await page.getByLabel('Destination X').fill('-5');
  await page.getByLabel('Destination Z').fill('0');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(activeIntent).toContainText('X -5, Z 0');
  await expect.poll(readStamina).toBeLessThan(initialStamina - 0.2);

  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(activeIntent).toHaveText('Holding position');
  const tiredStamina = await readStamina();
  await expect.poll(readStamina).toBeGreaterThan(tiredStamina + 0.2);

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const restedStamina = await stamina.textContent();
  const restedTick = await tick.textContent();
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(restedTick!);
  await expect(stamina).toHaveText(restedStamina!);
  await expect(wound).toBeVisible();
  expect(errors).toEqual([]);
});
