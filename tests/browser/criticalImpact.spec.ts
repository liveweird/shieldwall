import { expect, test } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 185_000 });

const comparisons = [
  { mode: 'fatal', outcome: 'Fatal' },
  { mode: 'ordinary', outcome: 'Incapacitated' },
  { mode: 'legacy', outcome: 'Incapacitated' },
];

for (const { mode, outcome } of comparisons) {
  test(`shows the observed defender outcome in the ${mode} comparison`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?mode=command&arena=critical-impact&impact=${mode}&renderer=webgl`);
    const trial = page.getByRole('region', { name: 'Critical impact comparison' });
    const detail = (name: string) =>
      trial.getByText(name, { exact: true }).locator('..').locator('dd');
    const setup = trial.getByRole('combobox', { name: 'Strike setup' });
    const drops = trial.getByRole('list', { name: 'Visible weapons on the ground' });

    await expect(setup).toHaveValue(mode);
    await expect(detail('Defender outcome')).toHaveText('Awaiting contact', timeout);
    await expect(detail('Outcome tick')).toHaveText('—');
    await expect(drops).toHaveCount(0);

    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(detail('Defender outcome')).toHaveText(outcome, timeout);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(detail('Outcome tick')).toHaveText('11');
    await expect(drops.locator('[data-ground-weapon-id="battlefield-weapon-3"]')).toHaveText(
      'Norse spear',
      timeout,
    );
    await expect(detail('Defender outcome')).toHaveText(outcome);

    await setup.selectOption(mode === 'fatal' ? 'ordinary' : 'fatal');
    await expect(detail('Defender outcome')).toHaveText('Awaiting contact', timeout);
    await expect(detail('Outcome tick')).toHaveText('—');
    await expect(drops).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
