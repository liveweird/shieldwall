import { expect, test } from '@playwright/test';

for (const size of [12, 40] as const) {
  test(`plays a seeded ${size}v${size} battle against the CPU, pauses at the outcome and restarts`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?mode=command&arena=skirmish&size=${size}&renderer=webgl`);
    await expect(
      page.getByText(`Reed versus Hill · ${size} versus ${size} · CPU opponent`, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(`Visible warriors: ${size * 2}`, { exact: true })).toBeVisible({
      timeout: 45_000,
    });
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const group = page.getByLabel('Selected group');
    const engage = page.getByRole('button', { name: 'Engage nearby' });
    const rate = page.getByRole('button', { name: '4×', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const objective = page.getByRole('region', { name: 'Battle objective' });
    await expect(tick).toHaveText('0');
    await expect(objective.getByText('Break the opposing force')).toBeVisible();
    await group.selectOption('reed-wall');
    await engage.click();
    await group.selectOption('reed-reserve');
    await engage.click();
    if (size === 40) {
      await group.selectOption('reed-wing');
      await engage.click();
    }
    await expect(tick).toHaveText('0');
    await rate.click();
    const impacts = page.getByRole('list', { name: 'Recent melee impacts' });
    await expect(impacts).toBeVisible({ timeout: 90_000 });
    await pause.click();
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    const pausedTick = await tick.textContent();
    await expect(impacts.getByText(/hill-/).first()).toBeVisible();
    await group.selectOption('reed-wall');
    await page.getByRole('button', { name: 'Focus group' }).click();
    await page.screenshot({ path: test.info().outputPath('skirmish-combat.png') });
    await expect(tick).toHaveText(pausedTick!);
    await rate.click();
    await expect(objective.getByRole('heading', { name: /Victory|Defeat|Draw/ })).toBeVisible({
      timeout: 180_000,
    });
    await expect(rate).toBeDisabled();
    await expect(engage).toBeDisabled();
    const finalTick = await tick.textContent();
    await page.getByRole('button', { name: 'Overlook' }).click();
    await page.waitForTimeout(300);
    await expect(tick).toHaveText(finalTick!);
    await page.screenshot({ path: test.info().outputPath('skirmish-result.png') });
    await objective.getByRole('link', { name: 'Restart battle' }).click();
    await expect(tick).toHaveText('0');
    await expect(objective.getByText('Break the opposing force')).toBeVisible();
    await expect(engage).toBeEnabled();
    expect(errors).toEqual([]);
  });
}
