import { expect, test } from './battlefieldTest.js';

const ready = { timeout: 45_000 };
const defender = 'reed-stance-defender-1';

for (const [mode, phaseAtImpact, releaseAtImpact, firstRelease] of [
  ['interrupted', 'Interrupted draw', '—', '—'],
  ['control', 'aiming', '—', '120'],
  ['legacy', 'aiming', '—', '120'],
  ['same-tick', 'recovery', '110', '110'],
  ['in-flight', 'recovery', '109', '109'],
] as const) {
  test(`${mode} shows whether Reed releases the arrow after the arm wound`, async ({ page }) => {
    await page.goto('/?mode=command&arena=bow-wound-interruption&renderer=webgl');
    const comparison = page.getByRole('region', { name: 'Bow wound interruption comparison' });
    const picker = comparison.getByLabel('Bow comparison');
    if (mode !== 'interrupted') await picker.selectOption(mode);
    await expect(picker).toHaveValue(mode);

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

    await playTo(110);
    await expect(detail('Incoming arrow')).toHaveText('Tick 110 · body hit · left arm');
    await expect(detail('Bow phase')).toHaveText(phaseAtImpact);
    await expect(detail('First Reed release')).toHaveText(releaseAtImpact);
    await expect(detail('Arrows left')).toHaveText(releaseAtImpact === '—' ? '3' : '2');
    if (mode === 'same-tick') await expect(pose).toHaveAttribute('data-pose-clip', 'Bow');
    if (mode === 'interrupted' || mode === 'in-flight')
      await expect(pose).toHaveAttribute('data-pose-clip', 'Hit');

    await playTo(120);
    await expect(detail('First Reed release')).toHaveText(firstRelease);
    await expect(detail('Arrows left')).toHaveText(firstRelease === '—' ? '3' : '2');
    if (mode === 'interrupted') {
      await expect(pose).toHaveAttribute('data-pose-clip', 'Idle');
      await playTo(140);
      await expect(detail('Bow phase')).toHaveText('drawing');
      await expect(pose).toHaveAttribute('data-pose-clip', 'Bow');
    }
  });
}
