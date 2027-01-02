import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };
const defender = 'reed-stance-defender-1';

for (const [mode, phaseEnd] of [
  ['response', '126'],
  ['control', '123'],
] as const) {
  test(`${mode} shows how the same arrow puncture changes preparation for a new spear thrust`, async ({
    page,
  }) => {
    await page.goto('/?mode=command&arena=arrow-wound-response&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Arrow wound response comparison' });
    const modes = comparison.getByRole('combobox', { name: 'Wound comparison' });
    if (mode === 'control') await modes.selectOption('control');
    await expect(modes).toHaveValue(mode);
    await page.getByLabel('Selected group').selectOption('reed-stance-defender', ready);
    await page.getByLabel('Inspect warrior').selectOption(defender, ready);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const clockPause = page.getByRole('button', { name: 'Pause', exact: true });
    const advance = async (target: string, rate: '1×' | '4×' = '4×') => {
      await page.getByRole('button', { name: rate, exact: true }).click();
      await expect(tick).toHaveText(target, ready);
      await expect(clockPause).toHaveAttribute('aria-pressed', 'true');
    };
    await advance('110');
    await expect(detail('Observed wound')).toHaveText('right arm · puncture');
    await expect(detail('Spear phase')).toHaveText('ready');
    await expect(detail('Extra preparation for a new attack')).toHaveText(
      mode === 'response' ? '+3 ticks' : 'None',
    );
    await expect(detail('Preparation penalty expires')).toHaveText(
      mode === 'response' ? '140' : '—',
    );

    await page.getByRole('button', { name: 'Engage nearby', exact: true }).click();
    await advance('111', '1×');
    await expect(detail('Spear phase')).toHaveText('wind up');
    await expect(detail('Phase ends')).toHaveText(phaseEnd);
    await advance('126');
    await expect(detail('Spear phase')).toHaveText('recovery');
    await advance('140');
    await expect(detail('Observed wound')).toHaveText('right arm · puncture');
    await expect(detail('Extra preparation for a new attack')).toHaveText('None');
  });
}
