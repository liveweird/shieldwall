import { expect, test, type Page } from '@playwright/test';

async function inspect(page: Page, group: string, warrior: string, weapon: string) {
  await page.getByLabel('Selected group').selectOption(group);
  await page.getByLabel('Inspect warrior').selectOption(warrior);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const projection = page.locator('[data-weapon-kind]');
  await expect(projection).toHaveAttribute('data-entity-id', warrior);
  await expect(projection).toHaveAttribute('data-weapon-kind', weapon);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(8);
}

test('presents the skinned leader, axe and bow silhouettes at tactical inspection scale', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Warrior kit inspection',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 3, axemen: 3, bowmen: 3, leader: 'hersir' },
          hill: { spearmen: 6, axemen: 2, bowmen: 2, leader: 'retinue-leader' },
        },
      }),
    );
  });
  await page.goto('/?mode=command&arena=custom&renderer=webgl');
  const status = page.locator('[data-friendly-cloaks]');
  await expect(status).toHaveAttribute('data-friendly-cloaks', '1', { timeout: 45_000 });

  const canvas = page.locator('canvas');
  await inspect(page, 'reed-spearmen', 'reed-spearmen-2', 'spear');
  await canvas.screenshot({ path: test.info().outputPath('norse-leader.png') });
  await inspect(page, 'reed-axemen', 'reed-axemen-1', 'axe');
  await canvas.screenshot({ path: test.info().outputPath('norse-axeman.png') });

  await inspect(page, 'reed-bowmen', 'reed-bowmen-1', 'sword');
  await page.getByRole('button', { name: 'Shoot visible targets' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(page.locator('[data-weapon-kind]')).toHaveAttribute('data-weapon-kind', 'bow');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(
    page.getByText('Requested rate', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('0×');
  await canvas.screenshot({ path: test.info().outputPath('norse-bowman.png') });
  expect(errors).toEqual([]);
});
