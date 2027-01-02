import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

for (const [mode, impact, state, morale] of [
  ['rout', 'Tick 9 · hit · left leg', 'routing', '18.13%'],
  ['steady', 'Tick 9 · hit · left leg', 'steady', '58.13%'],
  ['blocked', 'Tick 9 · shield block', 'shaken', '29.86%'],
] as const) {
  test(`${mode} shows who holds position after the opening strike`, async ({ page }) => {
    await page.goto('/?mode=command&arena=wound-morale&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Wound morale comparison' });
    const picker = comparison.getByLabel('Morale comparison');
    if (mode !== 'rout') await picker.selectOption(mode);
    await expect(picker).toHaveValue(mode);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const play = page.getByRole('button', { name: '4×', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const move = page.getByRole('button', { name: 'Issue move', exact: true });
    const orders = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(move).toBeEnabled(ready);

    await play.click();
    await expect(tick).toHaveText('9', ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(detail('Incoming strike')).toHaveText(impact);
    await expect(detail('Morale state')).toHaveText(state);
    await expect(detail('Morale')).toHaveText(morale);
    await expect(detail('Available to move')).toHaveText(mode === 'rout' ? '0' : '1');
    const positionAtHit = await detail('Defender position').textContent();
    if (mode === 'rout') await expect(move).toBeDisabled();
    else await expect(move).toBeEnabled();

    await play.click();
    await expect(tick).toHaveText('29', ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    if (mode === 'rout') await expect(detail('Defender position')).not.toHaveText(positionAtHit!);
    else await expect(detail('Defender position')).toHaveText(positionAtHit!);
    await expect(orders).toContainText('No commands submitted');
  });
}
