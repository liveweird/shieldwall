import { expect, test } from '@playwright/test';

test('reorients through the Worker and keeps paused positions and the gapped formation', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const workers: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto('/?mode=command&arena=turning-yard&renderer=webgl');

  const group = page.getByLabel('Selected group');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const fastForward = page.getByRole('button', { name: '4×', exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const preferred = page
    .getByText('Preferred formation', { exact: true })
    .locator('..')
    .locator('dd');
  const command = page.getByRole('region', { name: 'Command lifecycle' }).locator('li').first();
  const turn = page.getByRole('button', { name: 'Reorient formation', exact: true });
  const roster = page.locator('.command-preview__member-list label');
  const facing = page.getByLabel('Facing (degrees)');

  await expect(page.getByRole('region', { name: 'Turning Yard tactical arena' })).toBeVisible();
  await expect(group.locator('option[value="reed-gapped-wall"]')).toHaveCount(1, {
    timeout: 45_000,
  });
  await group.selectOption('reed-gapped-wall');
  await page.getByText('Formation', { exact: true }).click();
  await page.getByText('Manage groups', { exact: true }).click();
  await expect(roster).toHaveCount(5);
  const start = await roster.allTextContents();
  await expect(tick).toHaveText('0');
  await facing.fill('180');
  await turn.click();
  await expect(command).toContainText('Reorient facing 180° · reed-gapped-wall r1');
  await expect(command.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');
  expect(await roster.allTextContents()).toEqual(start);

  await play.click();
  await expect(movement).toHaveText('moving');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(movement).toHaveText('moving');
  const pausedTick = await tick.textContent();
  const pausedPositions = await roster.allTextContents();
  expect(pausedPositions).not.toEqual(start);
  await page.waitForTimeout(250);
  await expect(tick).toHaveText(pausedTick!);
  expect(await roster.allTextContents()).toEqual(pausedPositions);

  await fastForward.click();
  await expect(movement).toHaveText('arrived', { timeout: 30_000 });
  await expect(preferred).toHaveText('Shieldwall · 4 files · facing 180°');
  await expect(roster).toHaveCount(5);
  expect(await roster.allTextContents()).not.toEqual(pausedPositions);
  await pause.click();

  await group.selectOption('reed-post-wall');
  await facing.fill('90');
  await turn.click();
  await fastForward.click();
  await expect(movement).toContainText('blocked', { timeout: 30_000 });
  await expect(command.getByText('executed', { exact: true })).toBeVisible();
  expect(workers.some((url) => url.includes('simulation.worker'))).toBe(true);
  expect(errors).toEqual([]);
});
