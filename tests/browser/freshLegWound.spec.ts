import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

for (const [mode, contact] of [
  ['injured', 'Tick 9 · hit · left leg'],
  ['blocked', 'Tick 9 · shield block'],
] as const) {
  test(`${mode} defender walks the same route after the opening strike`, async ({ page }) => {
    await page.goto('/?mode=command&arena=fresh-leg-wound&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Leg wound comparison' });
    const layout = comparison.getByLabel('Opening strike');
    if (mode === 'blocked') await layout.selectOption(mode);
    await expect(layout).toHaveValue(mode);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const move = page.getByRole('button', { name: 'Issue move', exact: true });
    const play = page.getByRole('button', { name: '4×', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const wounds = mode === 'blocked' ? '0' : '1';
    await expect(move).toBeEnabled(ready);
    await expect(page.getByLabel('Destination X')).toHaveValue('0');
    await expect(page.getByLabel('Destination Z')).toHaveValue('-6');
    await expect(detail('Position Z')).toHaveText('0.00 m');
    await play.click();
    await expect(detail('First contact')).toHaveText(contact, ready);
    await expect(pause).toHaveAttribute('aria-pressed', 'true');
    await expect(tick).toHaveText('9');
    await expect(detail('Wounds')).toHaveText(wounds);
    await move.click();
    const commands = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(commands.getByText('accepted', { exact: true })).toBeVisible();
    await expect(commands).toContainText('Accepted at tick 9; scheduled for 10.');
    await expect(detail('Position Z')).toHaveText('0.00 m');

    await play.click();
    await expect(commands.getByText('executed', { exact: true })).toBeVisible();
    await expect(commands).toContainText('Executed at tick 10.');
    await expect(detail('Position Z')).toHaveText('-6.00 m', ready);
    await pause.click();
    await expect(detail('Wounds')).toHaveText(wounds);
    if (mode === 'blocked') await expect(detail('Blood loss')).toHaveText('0.000%');
    else
      await expect
        .poll(async () => Number.parseFloat((await detail('Blood loss').textContent()) ?? ''))
        .toBeGreaterThan(0);
  });
}
