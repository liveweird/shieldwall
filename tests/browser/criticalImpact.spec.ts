import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 55_000 };

for (const [mode, outcome, severity, casualties] of [
  ['fatal', 'Fatal', '0.721511', 'Reed fatalities 1 · incapacitated 0'],
  ['ordinary', 'Incapacitated', '0.706480', 'Reed fatalities 0 · incapacitated 1'],
  ['legacy', 'Incapacitated', '0.721511', 'Reed incapacitated: 1'],
] as const) {
  test(`${mode} shows the defender outcome after the same spear drop`, async ({ page }) => {
    await page.goto('/?mode=command&arena=critical-impact&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Critical impact comparison' });
    const setup = comparison.getByLabel('Strike setup');
    if (mode !== 'fatal') await setup.selectOption(mode);
    await expect(setup).toHaveValue(mode);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const ground = comparison.getByRole('list', { name: 'Visible weapons on the ground' });
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const play = page.getByRole('button', { name: '4×', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    await expect(detail('Defender outcome')).toHaveText('Active', ready);
    await expect(ground).toHaveCount(0);
    await play.click();
    await expect(tick).toHaveText('11', ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(detail('Defender outcome')).toHaveText(outcome);
    await expect(detail('Impact tick')).toHaveText('11');
    await expect(detail('New head wound')).toHaveText(`puncture · ${severity}`);
    await expect(ground.getByRole('listitem')).toHaveAttribute(
      'data-ground-weapon-id',
      'battlefield-weapon-3',
    );
    const log = page.getByRole('region', { name: 'Combat log' });
    await expect(log.getByText(casualties, { exact: true })).toBeVisible();

    if (mode === 'fatal') {
      await play.click();
      const objective = page.getByRole('region', { name: 'Battle objective' });
      await expect(objective.getByText(casualties, { exact: true })).toBeVisible(ready);
      await expect(pause).toHaveAttribute('aria-pressed', 'true');
      await setup.selectOption('ordinary');
      await expect(setup).toHaveValue('ordinary');
      await expect(detail('Defender outcome')).toHaveText('Active', ready);
      await expect(tick).toHaveText('0');
      await expect(ground).toHaveCount(0);
    }
  });
}

test('starts the default battle even when the arena query matches an inherited object key', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=toString&renderer=webgl');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(tick).toHaveText('0', ready);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(tick).toHaveText(/^[1-9]\d*$/, ready);
});
