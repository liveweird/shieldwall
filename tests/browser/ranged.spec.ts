import { expect, test } from '@playwright/test';

test('switches to the bow, freezes visible flight during pause and exhausts finite quivers', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=ranged&renderer=webgl');
  await expect(page.getByText('Archery drill · 4 versus 6')).toBeVisible();
  await expect(page.getByText('Visible warriors: 10', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const detail = (name: string) =>
    page.getByText(name, { exact: true }).locator('..').locator('dd');
  const ammo = page
    .getByText('Group arrows remaining', { exact: true })
    .locator('..')
    .locator('strong');
  const flight = page
    .getByText('Arrows in flight', { exact: true })
    .locator('..')
    .locator('strong');
  const rendered = page.locator('[data-projectile-count]');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const normalRate = page.getByRole('button', { name: '1×', exact: true });
  const fastRate = page.getByRole('button', { name: '4×', exact: true });
  const shoot = page.getByRole('button', { name: 'Shoot visible targets' });
  await page.getByLabel('Selected group').selectOption('reed-archers');
  await page.getByLabel('Inspect warrior').selectOption('reed-archer-1');
  await expect(detail('Weapon mode')).toHaveText('melee');
  await expect(detail('Arrows remaining')).toHaveText('3');
  await expect(ammo).toHaveText('12');
  await shoot.click();
  await expect(tick).toHaveText('0');
  await expect(ammo).toHaveText('12');
  // Pause on the first rendered draw before automation latency can let a volley release.
  const drawTransition = await page.evaluateHandle(() => {
    const detail = (name: string) =>
      [...document.querySelectorAll('dt')].find((item) => item.textContent === name)
        ?.nextElementSibling;
    const weapon = detail('Weapon mode');
    const phase = detail('Ranged phase');
    const pauseButton = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!weapon || !phase || !pauseButton) throw new Error('Missing archer controls');
    const transition = { switchedToBow: false };
    const observer = new MutationObserver(() => {
      transition.switchedToBow ||= weapon.textContent?.trim() === 'Switching to bow';
      if (phase.textContent?.trim() !== 'drawing') return;
      observer.disconnect();
      pauseButton.click();
    });
    const changes = { childList: true, subtree: true, characterData: true };
    observer.observe(weapon, changes);
    observer.observe(phase, changes);
    return transition;
  });
  await normalRate.click();
  await expect(detail('Ranged phase')).toHaveText('drawing');
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  expect(await drawTransition.jsonValue()).toEqual({ switchedToBow: true });
  await drawTransition.dispose();
  const pausedTick = await tick.textContent();
  await expect(ammo).toHaveText('12');
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect(page.locator('[data-weapon-kind]')).toHaveAttribute('data-weapon-kind', 'bow');
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(pausedTick!);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('archery-draw.png') });

  // Pause on the first observation containing live flight, then inspect the rendered mesh at that tick.
  await flight.evaluate((output) => {
    const pauseButton = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pauseButton) throw new Error('Missing pause control');
    const observer = new MutationObserver(() => {
      if (Number(output.textContent) > 0) {
        observer.disconnect();
        pauseButton.click();
      }
    });
    observer.observe(output, { childList: true, subtree: true, characterData: true });
  });
  await normalRate.click();
  await expect
    .poll(async () => Number(await rendered.getAttribute('data-projectile-count')), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(ammo).toHaveText('8');
  const frozenTick = (await tick.textContent())!;
  await expect(rendered).toHaveAttribute('data-projectile-observed-tick', frozenTick);
  const frozenId = await rendered.getAttribute('data-projectile-id');
  const frozenZ = await rendered.getAttribute('data-projectile-z');
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.screenshot({ path: test.info().outputPath('archery-flight.png') });
  await page.waitForTimeout(300);
  await expect(tick).toHaveText(frozenTick);
  await expect(rendered).toHaveAttribute('data-projectile-id', frozenId!);
  await expect(rendered).toHaveAttribute('data-projectile-z', frozenZ!);
  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await fastRate.click();
  await expect(flight).toHaveText('0');
  await expect(page.getByRole('list', { name: 'Recent ranged events' })).toBeVisible();
  await expect(ammo).toHaveText('8');
  await pause.click();
  await shoot.click();
  await fastRate.click();
  await expect(ammo).toHaveText('0', { timeout: 45_000 });
  await expect(shoot).toBeDisabled();
  await expect(flight).toHaveText('0');
  await expect(detail('Weapon mode')).toHaveText('melee');
  await pause.click();
  await page.screenshot({ path: test.info().outputPath('archery-exhausted.png'), fullPage: true });
  await page.getByRole('link', { name: 'Restart archery drill' }).click();
  await expect(tick).toHaveText('0');
  await expect(ammo).toHaveText('12');
  expect(errors).toEqual([]);
});

test('the mixed skirmish CPU shoots with the same rendered ranged lifecycle', async ({ page }) => {
  test.setTimeout(100_000);
  await page.goto('/?mode=command&arena=ranged-skirmish&renderer=webgl');
  await expect(page.getByText('Reed versus Hill · 12 versus 12 · Bows and melee')).toBeVisible();
  await expect(page.getByText('Visible warriors: 24', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const group = page.getByLabel('Selected group');
  await group.selectOption('reed-wall');
  await page.getByRole('button', { name: 'Engage nearby' }).click();
  await group.selectOption('reed-reserve');
  await page.getByRole('button', { name: 'Shoot visible targets' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const ranged = page.getByRole('list', { name: 'Recent ranged events' });
  await expect(ranged.getByText(/hill-reserve/).first()).toBeVisible({ timeout: 40_000 });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByText('Enemy contacts', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('12');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('mixed-skirmish.png') });
});
