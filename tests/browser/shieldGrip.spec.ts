import { expect, test } from '@playwright/test';
import { trackWarriorMeshResources, visibleWarriorMeshes } from './warriorMeshes.js';

const timeout = { timeout: 60_000 };
const defenderId = 'reed-stance-defender-1';
test.describe.configure({ timeout: 185_000 });

for (const { mode, hold, pose, contact } of [
  { mode: 'healthy', hold: 'Braced', pose: 'Guard', contact: 'shield block' },
  { mode: 'injured', hold: 'Held unbraced', pose: 'Idle', contact: 'hit · right leg' },
  { mode: 'legacy', hold: 'Braced', pose: 'Guard', contact: 'shield block' },
]) {
  test(`matches held shield geometry and first contact in the ${mode} comparison`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await trackWarriorMeshResources(page);
    await page.goto(`/?mode=command&arena=shield-grip&grip=${mode}&renderer=webgl`);
    const comparison = page.getByRole('region', { name: 'Shield grip comparison' });
    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    await expect(detail('Shield hold')).toHaveText(hold, timeout);
    await expect(detail('Carried shield')).toHaveText('Norse round shield');
    await expect(detail('First contact')).toHaveText('—');

    await page.getByLabel('Inspect warrior').selectOption(defenderId);
    const projection = page.locator(`output[data-entity-id="${defenderId}"]`);
    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    await expect(projection).toHaveAttribute('data-warrior-detail', 'low', timeout);
    await expect(projection).toHaveAttribute('data-pose-clip', pose, timeout);
    await expect
      .poll(() => visibleWarriorMeshes(page, defenderId, ['Shield']), timeout)
      .toEqual(['Shield']);
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(projection).toHaveAttribute('data-warrior-detail', 'high', timeout);
    await expect(projection).toHaveAttribute('data-pose-clip', pose, timeout);
    await expect
      .poll(() => visibleWarriorMeshes(page, defenderId, ['Shield']), timeout)
      .toEqual(['Shield']);
    if (mode === 'injured') {
      await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
        path: testInfo.outputPath('unbraced-held-shield.png'),
      });
    }

    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(detail('First contact')).toHaveText(`Tick 9 · ${contact}`, timeout);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(detail('Carried shield')).toHaveText('Norse round shield');
    expect(errors).toEqual([]);
  });
}
