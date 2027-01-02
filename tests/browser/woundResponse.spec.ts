import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };
const defender = 'reed-stance-defender-1';

for (const [mode, opening, phase, openingEnd, nextEnd] of [
  ['response', 'Tick 9 · hit · left leg', 'Interrupted recovery', '27', '39'],
  ['control', 'Tick 9 · hit · left leg', 'Interrupted recovery', '27', '37'],
  ['blocked', 'Tick 9 · shield block', 'wind up', '11', null],
] as const) {
  test(`${mode} shows the opening response and the committed second wind-up`, async ({ page }) => {
    await page.goto('/?mode=command&arena=wound-response&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Wound response comparison' });
    const modes = comparison.getByRole('combobox', { name: 'Wound comparison' });
    if (mode !== 'response') await modes.selectOption(mode);
    await expect(modes).toHaveValue(mode);
    await page.getByLabel('Inspect warrior').selectOption(defender, ready);
    const pose = page.locator(`output[data-entity-id="${defender}"]`);
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(pose).toHaveAttribute('data-warrior-detail', 'high', ready);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const extra = detail('Extra preparation for a new attack');
    const expires = detail('Preparation penalty expires');
    await expect(extra).toHaveText('None');
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(tick).toHaveText('9', ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(detail('Incoming strike')).toHaveText(opening);
    await expect(detail('Spear phase')).toHaveText(phase);
    await expect(detail('Phase ends')).toHaveText(openingEnd);
    await expect(extra).toHaveText(mode === 'response' ? '+3 ticks' : 'None');
    await expect(expires).toHaveText(mode === 'response' ? '39' : '—');
    await expect(pose).toHaveAttribute('data-pose-tick', '9', ready);
    await expect(pose).toHaveAttribute('data-pose-clip', mode === 'blocked' ? /Thrust$/ : 'Hit');

    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    await expect(pose).toHaveAttribute('data-warrior-detail', 'low', ready);
    await expect(tick).toHaveText('9');
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(tick).toHaveText('27', ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(detail('Spear phase')).toHaveText('wind up');
    if (nextEnd) await expect(detail('Phase ends')).toHaveText(nextEnd);
    await expect(extra).toHaveText(mode === 'response' ? '+2 ticks' : 'None');
    await expect(pose).toHaveAttribute('data-pose-tick', '27', ready);
    await expect(pose).toHaveAttribute('data-pose-clip', /Thrust$/);
  });
}
