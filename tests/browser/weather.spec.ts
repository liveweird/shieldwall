import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function pauseWhenText(locator: ReturnType<Page['locator']>, text: string) {
  await locator.evaluate((value, expected) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const stop = () => {
      if (value.textContent?.trim() !== expected) return false;
      pause.click();
      return true;
    };
    if (stop()) return;
    const observer = new MutationObserver(() => {
      if (!stop()) return;
      observer.disconnect();
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });
  }, text);
}

async function moveCamera(page: Page) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.press('Escape');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing tactical canvas');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -420);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 135, y + 55, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 175, y + 90, { steps: 7 });
  await page.mouse.up({ button: 'right' });
}

test('moving front hides and restores fixed contacts while paused rain and fog stay authoritative', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=weather&weather=front&renderer=webgl');

  await expect(page.getByText('Weather field · Stationary sight line')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Weather setting' })).toHaveValue('front');
  const visual = page.locator('[data-fog-end-meters]');
  const tick = metric(page, 'Battle tick');
  const visible = metric(page, 'Visible enemies');
  const remembered = metric(page, 'Last-seen enemies');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fast = page.getByRole('button', { name: '4×', exact: true });

  await expect(visual).toHaveAttribute('data-fog-end-meters', '140', { timeout: 45_000 });
  await expect(visible).toHaveText('6');
  await expect(visual).toHaveAttribute('data-enemy-meshes', /^[1-9]\d*$/);
  await pauseWhenText(visible, '0');
  await fast.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await expect(remembered).toHaveText('6');
  await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visual).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visual).toHaveAttribute('data-pickable-contacts', '0');
  await expect
    .poll(async () => Number(await visual.getAttribute('data-rain-streaks')))
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect
    .poll(async () => Number(await visual.getAttribute('data-fog-end-meters')))
    .toBeGreaterThan(19);
  const overlookFog = Number(await visual.getAttribute('data-fog-end-meters'));
  await page.screenshot({ path: test.info().outputPath('front-obscured-overlook.png') });
  expect(overlookFog).toBeGreaterThan(19);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect
    .poll(async () => Number(await visual.getAttribute('data-fog-end-meters')))
    .toBeLessThan(overlookFog);
  const closeFog = Number(await visual.getAttribute('data-fog-end-meters'));
  expect(closeFog).toBeGreaterThanOrEqual(19);
  await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
  await page.screenshot({ path: test.info().outputPath('front-obscured-close.png') });

  const frozenTick = await tick.textContent();
  const frozenPhase = await visual.getAttribute('data-rain-phase');
  await moveCamera(page);
  await expect(tick).toHaveText(frozenTick!);
  await expect(visual).toHaveAttribute('data-rain-phase', frozenPhase!);
  await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
  await page.screenshot({ path: test.info().outputPath('front-obscured-paused.png') });

  await pauseWhenText(visible, '6');
  await fast.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThanOrEqual(390);
  await expect(remembered).toHaveText('0');
  await expect(visual).toHaveAttribute('data-enemy-meshes', /^[1-9]\d*$/);
  await page.screenshot({ path: test.info().outputPath('front-cleared.png') });
  expect(errors).toEqual([]);
});

test('moonlit presentation stays readable without revealing hidden enemies', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=weather&weather=night&renderer=webgl');

  await expect(page.getByRole('combobox', { name: 'Weather setting' })).toHaveValue('night');
  await expect(page.getByText('Moonlight · 0.015 lx')).toBeVisible();
  await expect(page.getByText(/m estimated$/)).toBeVisible();
  const visual = page.locator('[data-moonlit]');
  await expect(visual).toHaveAttribute('data-moonlit', 'true', { timeout: 45_000 });
  await expect(metric(page, 'Visible enemies')).toHaveText('0');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('0');
  await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visual).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visual).toHaveAttribute('data-pickable-contacts', '0');
  await expect(page.getByRole('link', { name: 'Restart weather field' })).toHaveAttribute(
    'href',
    /arena=weather.*weather=night/,
  );
  await page.screenshot({ path: test.info().outputPath('moonlit-hidden-enemies.png') });
  expect(errors).toEqual([]);
});
