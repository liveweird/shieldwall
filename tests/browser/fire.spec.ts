import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function pauseAtTick(page: Page, minimumTick: number): Promise<void> {
  const tick = metric(page, 'Battle tick');
  await tick.evaluate((value, minimum) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const stop = () => {
      if (Number(value.textContent) < minimum) return false;
      pause.click();
      return true;
    };
    if (stop()) return;
    const observer = new MutationObserver(() => {
      if (!stop()) return;
      observer.disconnect();
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });
  }, minimumTick);
}

async function moveCamera(page: Page): Promise<void> {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.press('Escape');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing tactical canvas');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -360);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 45, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
}

test('dry Ember Meadow presents observed flame and freezes its phase with battle time', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=fire&fire=dry&renderer=webgl');

  await expect(page.getByText('Ember Meadow · Dry wind')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Fire conditions' })).toHaveValue('dry');
  await expect(page.getByText(/Withdraw Reed archers to X 0, Z 17/)).toBeVisible();
  const visual = page.locator('[data-fire-effects]');
  await expect(visual).toHaveAttribute('data-fire-flames', /^[1-9]\d*$/, { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-fire-meshes', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-fire-warm-lights', /^[1-9]\d*$/);
  await page.screenshot({ path: test.info().outputPath('fire-dry-initial.png') });

  await pauseAtTick(page, 125);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect
    .poll(async () => Number(await metric(page, 'Battle tick').textContent()))
    .toBeGreaterThanOrEqual(125);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 45_000 },
  );
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  await expect
    .poll(async () =>
      Number(
        (await page.getByText('Burn injuries').locator('..').locator('dd').textContent())?.match(
          /^\d+/,
        )?.[0],
      ),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(async () =>
      Number(await page.getByText('Shaken / routing').locator('..').locator('dd').textContent()),
    )
    .toBeGreaterThan(0);

  const frozenTick = await metric(page, 'Battle tick').textContent();
  const frozenPhase = String(Number(frozenTick) % 120);
  await expect(visual).toHaveAttribute('data-fire-observed-tick', frozenTick!);
  await expect(visual).toHaveAttribute('data-fire-phase', frozenPhase);
  await moveCamera(page);
  await expect(metric(page, 'Battle tick')).toHaveText(frozenTick!);
  await expect(visual).toHaveAttribute('data-fire-observed-tick', frozenTick!);
  await expect(visual).toHaveAttribute('data-fire-phase', frozenPhase);
  await expect(visual).toHaveAttribute('data-fire-flames', /^[1-9]\d*$/);
  await page.screenshot({ path: test.info().outputPath('fire-dry-paused.png') });
  await expect(page.getByRole('link', { name: 'Restart Ember Meadow' })).toHaveAttribute(
    'href',
    /arena=fire.*fire=dry/,
  );
  expect(errors).toEqual([]);
});

test('wet Ember Meadow shows rain without inventing hidden fire', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=fire&fire=wet&renderer=webgl');

  await expect(page.getByRole('combobox', { name: 'Fire conditions' })).toHaveValue('wet');
  const visual = page.locator('[data-fire-effects]');
  await expect(visual).toHaveAttribute('data-fire-effects', '0', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-fire-meshes', '0');
  await expect(visual).toHaveAttribute('data-fire-warm-lights', '0');
  await expect
    .poll(async () => Number(await visual.getAttribute('data-rain-streaks')))
    .toBeGreaterThan(0);
  await expect(page.getByText('Burn injuries').locator('..').locator('dd')).toContainText('0 Reed');
  await page.screenshot({ path: test.info().outputPath('fire-wet-hidden.png') });
  expect(errors).toEqual([]);
});

test('moonlit Ember Meadow keeps visible flames lit without revealing every enemy', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?mode=command&arena=fire&fire=night&renderer=webgl');

  await expect(page.getByRole('combobox', { name: 'Fire conditions' })).toHaveValue('night');
  const visual = page.locator('[data-fire-effects]');
  await expect(visual).toHaveAttribute('data-moonlit', 'true', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-fire-flames', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-fire-warm-lights', /^[1-9]\d*$/);
  await expect(metric(page, 'Visible enemies')).not.toHaveText('6');
  await page.screenshot({ path: test.info().outputPath('fire-night-lit.png') });
});
