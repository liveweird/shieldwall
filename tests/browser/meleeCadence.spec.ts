import { expect, test } from '@playwright/test';

test('shows separate Worker strike ticks and the same paused pose in close and tactical views', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=melee-cadence&renderer=webgl');
  await expect(page.getByText('Melee Timing · Matched shieldwalls')).toBeVisible();

  const control = page.getByRole('combobox', { name: 'Attack timing' });
  await expect(control).toHaveValue('varied');
  const inspect = page.getByLabel('Inspect warrior');
  await inspect.selectOption('reed-cadence-001', { timeout: 45_000 });
  const metric = (name: string) => page.getByText(name, { exact: true }).locator('..');
  const latestStrike = metric('Latest strike').locator('dd');
  const phase = metric('Combat phase').locator('dd');
  const clock = metric('Battle tick').locator('strong');
  const pose = page.locator('[data-warrior-detail]');
  const close = page.getByRole('button', { name: 'Close inspection' });
  await close.click();
  await expect(pose).toHaveAttribute('data-warrior-detail', 'high');
  await expect(clock).toHaveText('0');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.evaluate((button: HTMLButtonElement) => {
    const readout = document.querySelector<HTMLElement>('[data-melee-phase-start]');
    if (!readout) throw new Error('Missing combat phase');
    const observer = new MutationObserver(() => {
      if (readout.dataset.meleePhaseStart === '15' && readout.textContent === 'recovery') {
        observer.disconnect();
        button.click();
      }
    });
    observer.observe(readout, { attributes: true, attributeFilter: ['data-melee-phase-start'] });
  });
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(latestStrike).toContainText('Tick 15');
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(phase).toHaveText('recovery');
  await expect(phase).toHaveAttribute('data-melee-phase-start', '15');
  const pausedTick = (await clock.textContent())!;
  await expect(pose).toHaveAttribute('data-pose-tick', pausedTick);
  const progress = (await pose.getAttribute('data-pose-progress'))!;
  expect(Number(progress)).toBeGreaterThanOrEqual(0.65);
  await page.screenshot({ path: test.info().outputPath('melee-cadence-close.png') });

  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(pose).toHaveAttribute('data-warrior-detail', 'low');
  await expect(pose).toHaveAttribute('data-pose-tick', pausedTick);
  await expect(pose).toHaveAttribute('data-pose-progress', progress);
  await expect(clock).toHaveText(pausedTick);
  await expect(latestStrike).toContainText('Tick 15');
  await inspect.selectOption('reed-cadence-003');
  await expect(latestStrike).toContainText('Tick 13');
  await expect(phase).toHaveAttribute('data-melee-phase-start', '13');
  await page.screenshot({ path: test.info().outputPath('melee-cadence-tactical.png') });

  await control.selectOption('fixed');
  await expect(page).toHaveURL(/arena=melee-cadence.*cadence=fixed/);
  await expect(control).toHaveValue('fixed');
  await expect(clock).toHaveText('0');
  expect(errors).toEqual([]);
});
