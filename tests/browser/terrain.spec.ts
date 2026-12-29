import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

function warriorDetail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

async function destination(page: Page, x: number, z: number) {
  await page.getByLabel('Destination X').fill(String(x));
  await page.getByLabel('Destination Z').fill(String(z));
}

async function sweepCamera(page: Page) {
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const selectedGroup = page.getByLabel('Selected group');
  const selectedGroupId = await selectedGroup.inputValue();
  await canvas.press('Escape');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing tactical canvas');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -450);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 150, y + 80, { steps: 9 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 190, y + 117, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await selectedGroup.selectOption(selectedGroupId);
  await page.getByRole('button', { name: 'Overlook' }).click();
}

test('renders the bed and water, previews a ford detour and wades at ground elevation', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=ford&renderer=webgl');
  await expect(page.getByText('Reedwater Ford · CPU skirmish')).toBeVisible();
  const visuals = page.locator('[data-terrain-ground-vertices]');
  await expect(visuals).toBeVisible({ timeout: 45_000 });
  await expect
    .poll(async () => Number(await visuals.getAttribute('data-terrain-water-triangles')))
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number(await visuals.getAttribute('data-terrain-vegetation-meshes')))
    .toBeGreaterThan(0);
  const tick = metric(page, 'Battle tick');
  const group = page.getByLabel('Selected group');
  await group.selectOption('reed-wall');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-4');
  await expect(warriorDetail(page, 'Ground elevation')).toHaveText('0.28 m');
  await expect(warriorDetail(page, 'Water depth')).toHaveText('0.00 m');
  await destination(page, -12, 0);
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Unreachable in known terrain', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Issue move' }).click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText(/impassable-terrain/)).toBeVisible();
  await expect(tick).toHaveText('0');

  await group.selectOption('reed-reserve');
  await page.getByRole('button', { name: 'Shoot visible targets' }).click();
  await group.selectOption('reed-wall');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-4');
  await destination(page, -8, -11);
  await page.getByRole('button', { name: 'Preview route' }).click();
  await expect(page.getByText('Formation-width route', { exact: true })).toBeVisible();
  await expect(page.getByText(/Travel cost .* dry-ground equivalent metres/)).toBeVisible();
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.screenshot({ path: test.info().outputPath('ford-route.png') });
  await page.getByRole('button', { name: 'Issue move' }).click();
  const depth = warriorDetail(page, 'Water depth');
  await depth.evaluate((value) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const observer = new MutationObserver(() => {
      if (parseFloat(value.textContent ?? '0') <= 0.1) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });
  });
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(pause).toHaveAttribute('aria-pressed', 'true', { timeout: 75_000 });
  await expect
    .poll(async () => parseFloat((await depth.textContent()) ?? '0'))
    .toBeGreaterThan(0.1);
  await expect(warriorDetail(page, 'Ground elevation')).toHaveText(/^-/);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await page.screenshot({ path: test.info().outputPath('ford-wading.png') });
  expect(errors).toEqual([]);
});

test('camera sweeps across a real ridge and woodland preserve simulation sight and dated contacts', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/?mode=command&arena=terrain-sight&renderer=webgl');
  await expect(page.getByText('Ridge and Grove · Terrain sight drill')).toBeVisible();
  const visuals = page.locator('[data-terrain-ground-vertices]');
  await expect(visuals).toHaveText('Visible warriors: 4', { timeout: 45_000 });
  await expect
    .poll(async () => Number(await visuals.getAttribute('data-terrain-vegetation-meshes')))
    .toBeGreaterThan(0);
  const visible = metric(page, 'Visible enemies');
  const remembered = metric(page, 'Last-seen enemies');
  const tick = metric(page, 'Battle tick');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fast = page.getByRole('button', { name: '4×', exact: true });
  await expect(visible).toHaveText('0');
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await sweepCamera(page);
  await expect(tick).toHaveText('0');
  await expect(visuals).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
  await page.screenshot({ path: test.info().outputPath('ridge-grove-unscouted.png') });

  await destination(page, -15, -7);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await fast.click();
  await expect(warriorDetail(page, 'Movement')).toHaveText('arrived', { timeout: 75_000 });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('Formation', { exact: true }).click();
  await page.getByLabel('Facing (degrees)').fill('180');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await fast.click();
  const sightings = page.getByRole('list', { name: 'Enemy sightings' });
  await expect(sightings.getByRole('listitem').filter({ hasText: 'hill-target-1' })).toContainText(
    'Visible',
    { timeout: 30_000 },
  );
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Facing (degrees)').fill('0');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await fast.click();
  await expect(visible).toHaveText('0', { timeout: 30_000 });
  await expect.poll(async () => Number(await remembered.textContent())).toBeGreaterThanOrEqual(3);
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const frozenTick = await tick.textContent();
  const frozenContacts = await sightings.allTextContents();
  await sweepCamera(page);
  await expect(tick).toHaveText(frozenTick!);
  expect(await sightings.allTextContents()).toEqual(frozenContacts);
  await expect(visuals).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
  await page.screenshot({ path: test.info().outputPath('ridge-grove-memory.png') });
});
