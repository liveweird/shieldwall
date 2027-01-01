import { expect, test } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 185_000 });

for (const { timing, bruise, incapacity } of [
  { timing: 'immediate', bruise: '34.0%', incapacity: '9' },
  { timing: 'delayed', bruise: '28.0%', incapacity: '27' },
]) {
  test(`keeps an observable record after ${timing} incapacity`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?mode=command&arena=wound-timing&timing=${timing}&renderer=webgl`);
    const trial = page.getByRole('region', { name: 'Wound timing comparison' });
    const detail = (name: string) =>
      trial.getByText(name, { exact: true }).locator('..').locator('dd');
    await expect(detail('Earlier torso bruise')).toHaveText(bruise, timeout);
    await expect(detail('Blood loss')).toHaveText('41.910%');
    await expect(detail('Incapacity tick')).toHaveText('—');
    await expect(detail('Torso impact tick')).toHaveText('—');

    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(detail('Torso impact tick')).toHaveText('9', timeout);
    await expect(detail('Incapacity tick')).toHaveText(incapacity, timeout);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const drops = trial.getByRole('list', { name: 'Visible weapons on the ground' });
    await expect(drops.locator('[data-ground-weapon-id="battlefield-weapon-3"]')).toHaveText(
      'Norse spear',
      timeout,
    );
    await expect(trial.getByRole('combobox', { name: 'Earlier injury' })).toHaveValue(timing);
    const after = timing === 'immediate' ? 'delayed' : 'immediate';
    await trial.getByRole('combobox', { name: 'Earlier injury' }).selectOption(after);
    await expect(detail('Incapacity tick')).toHaveText('—', timeout);
    await expect(detail('Blood loss')).toHaveText('41.910%');
    await expect(drops).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
