import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function sweepCamera(page: Page) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const selectedGroup = page.getByLabel('Selected group');
  const selectedGroupId = await selectedGroup.inputValue();
  await canvas.press('Escape');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing tactical canvas');
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.wheel(0, -500);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(centerX + 110, centerY + 45, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(centerX + 150, centerY + 80, { steps: 7 });
  await page.mouse.up({ button: 'right' });
  await selectedGroup.selectOption(selectedGroupId);
  await page.getByRole('button', { name: 'Overlook' }).click();
}

test('scouts around cover and preserves last seen contacts across camera movement and active pause', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=perception&renderer=webgl');
  const visuals = page.locator('[data-last-seen-count]');
  const tick = metric(page, 'Battle tick');
  const visible = metric(page, 'Visible enemies');
  const memory = metric(page, 'Last-seen enemies');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const fast = page.getByRole('button', { name: '4×', exact: true });
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const sightList = page.getByRole('list', { name: 'Enemy sightings' });
  await expect(page.getByText('Sight drill · Scout around cover')).toBeVisible();
  await expect(visuals).toHaveText('Visible warriors: 4', { timeout: 45_000 });
  await expect(visible).toHaveText('0');
  await expect(memory).toHaveText('0');
  await expect(visuals).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
  await sweepCamera(page);
  await expect(tick).toHaveText('0');
  await expect(visible).toHaveText('0');
  await expect(visuals).toHaveText('Visible warriors: 4');
  await page.screenshot({ path: test.info().outputPath('unscouted-overview.png') });

  await page.getByLabel('Destination X').fill('13');
  await page.getByLabel('Destination Z').fill('6');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await fast.click();
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await pause.click();
  await page.getByText('Formation', { exact: true }).click();
  await page.getByLabel('Files per rank').fill('4');
  await page.getByLabel('Facing (degrees)').fill('180');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await fast.click();
  await expect(visible).toHaveText('6', { timeout: 30_000 });
  await expect(visuals).toHaveText('Visible warriors: 10');
  await expect
    .poll(async () => Number(await visuals.getAttribute('data-enemy-shadow-casters')))
    .toBeGreaterThan(0);
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
  await pause.click();
  await page.getByRole('button', { name: 'Overlook' }).click();
  await page.screenshot({ path: test.info().outputPath('sighted-overview.png') });

  await page.getByLabel('Facing (degrees)').fill('0');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await fast.click();
  await expect(visible).toHaveText('0', { timeout: 30_000 });
  await expect(memory).toHaveText('6');
  await expect(visuals).toHaveText('Visible warriors: 4');
  await expect(visuals).toHaveAttribute('data-last-seen-count', '6');
  await expect(visuals).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  const remembered = await sightList.allTextContents();
  await sweepCamera(page);
  await expect(tick).toHaveText(pausedTick!);
  expect(await sightList.allTextContents()).toEqual(remembered);
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await page.screenshot({ path: test.info().outputPath('last-seen-overview.png') });

  await page.getByLabel('Facing (degrees)').fill('180');
  await page.getByRole('button', { name: 'Form formation' }).click();
  await fast.click();
  await expect(visible).toHaveText('6', { timeout: 30_000 });
  await expect(memory).toHaveText('0');
  await expect(visuals).toHaveText('Visible warriors: 10');
  await expect(visuals).toHaveAttribute('data-last-seen-count', '0');
  await pause.click();
  expect(errors).toEqual([]);
});
