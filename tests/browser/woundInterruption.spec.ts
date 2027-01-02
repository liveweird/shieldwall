import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };
const defender = 'reed-stance-defender-1';

for (const [mode, incoming, phaseAtNine, contactAtEleven] of [
  ['interrupted', 'Tick 9 · hit · left leg', 'Interrupted recovery', '—'],
  ['legacy', 'Tick 9 · hit · left leg', 'wind up', 'Tick 11 · shield block'],
  ['blocked', 'Tick 9 · shield block', 'wind up', 'Tick 11 · shield block'],
] as const) {
  test(`${mode} shows whether the spear lands and when the defender can attack again`, async ({
    page,
  }) => {
    await page.goto('/?mode=command&arena=wound-interruption&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Wound interruption comparison' });
    const modePicker = comparison.getByLabel('Attack comparison');
    if (mode !== 'interrupted') await modePicker.selectOption(mode);
    await expect(modePicker).toHaveValue(mode);

    const detail = (name: string) =>
      comparison.getByText(name, { exact: true }).locator('..').locator('dd');
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const play = page.getByRole('button', { name: '4×', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const pose = page.locator(`output[data-entity-id="${defender}"]`);
    await page.getByLabel('Inspect warrior').selectOption(defender, ready);
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(pose).toHaveAttribute('data-warrior-detail', 'high', ready);

    async function playTo(checkpoint: number) {
      await play.click();
      await expect(tick).toHaveText(String(checkpoint), ready);
      await expect(pause).toHaveAttribute('aria-pressed', 'true');
      await expect(pose).toHaveAttribute('data-pose-tick', String(checkpoint), ready);
    }

    await playTo(9);
    await expect(detail('Incoming strike')).toHaveText(incoming);
    await expect(detail('Spear phase')).toHaveText(phaseAtNine);
    await expect(pose).toHaveAttribute(
      'data-pose-clip',
      mode === 'interrupted' ? 'Hit' : /Thrust$/,
    );
    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    await expect(pose).toHaveAttribute('data-warrior-detail', 'low', ready);
    await expect(pose).toHaveAttribute('data-pose-tick', '9');

    await playTo(11);
    await expect(detail('First spear contact')).toHaveText(contactAtEleven);
    await expect(pose).toHaveAttribute(
      'data-pose-clip',
      mode === 'interrupted' ? 'Hit' : /Thrust$/,
    );

    await playTo(27);
    await expect(detail('Spear phase')).toHaveText('wind up');
    await expect(pose).toHaveAttribute('data-pose-clip', /Thrust$/);
  });
}
