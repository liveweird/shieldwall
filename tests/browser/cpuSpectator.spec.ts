import { expect, test } from '@playwright/test';

test('watches both CPU factions through the real worker without issuing player orders', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  const watch = page.getByRole('link', { name: 'Watch CPU vs CPU' });
  await expect(watch).toHaveAttribute('href', '/?mode=command&arena=skirmish&spectate=1');
  await watch.click();

  await expect(page.getByRole('heading', { name: 'CPU vs CPU' })).toBeVisible();
  await expect(page.getByText('Reed versus Hill · 12 versus 12 · CPU vs CPU')).toBeVisible();
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await expect(page.getByRole('link', { name: '40v40 skirmish' })).toHaveAttribute(
    'href',
    '/?mode=command&arena=skirmish&size=40&spectate=1',
  );
  await page.keyboard.press('Escape');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const faction = page.getByLabel('View faction');
  const group = page.getByLabel('Selected group');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const intent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(tick).toHaveText('0');
  await expect(page.getByRole('heading', { name: 'Orders' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Engage nearby' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Issue move' })).toHaveCount(0);

  await group.selectOption('reed-wall');
  const reedStart = await position.textContent();
  await faction.selectOption('hill');
  await expect(group).toHaveValue('hill-wall');
  const hillStart = await position.textContent();
  await expect(tick).toHaveText('0');
  await faction.selectOption('reed');
  await expect(group).toHaveValue('reed-wall');

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect
    .poll(async () => Number(await tick.textContent()), { timeout: 45_000 })
    .toBeGreaterThan(80);
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  await expect(position).not.toHaveText(reedStart!);
  await expect(intent).not.toHaveText('Holding position');
  await faction.selectOption('hill');
  await expect(group).toHaveValue('hill-wall');
  await expect(position).not.toHaveText(hillStart!);
  await expect(intent).not.toHaveText('Holding position');
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.getByRole('button', { name: 'Focus group' }).click();
  await expect(tick).toHaveText(pausedTick!);
  await page.getByRole('link', { name: 'Restart 12v12' }).click();
  await expect(tick).toHaveText('0');
  await expect(faction).toHaveValue('reed');
  await expect(group).toHaveValue('reed-wall');
  await expect(position).toHaveText(reedStart!);
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});
