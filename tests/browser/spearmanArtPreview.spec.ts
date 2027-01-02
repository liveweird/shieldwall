import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test, type Locator, type Page } from './battlefieldTest.js';
import { visibleWarriorMeshes } from './warriorMeshes.js';

const greenPikeAsset = '/assets/green-pike.glb';

test.describe(() => {
  // Keep the inspection viewport while reducing the software-rendered capture cost.
  test.use({ deviceScaleFactor: 0.6 });
  test.describe.configure({ timeout: 240_000 });

  test('focuses the Norse spearman preview while keeping the fitted formation', async ({
    page,
  }) => {
    const assetResponses: number[] = [];
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === greenPikeAsset)
        assetResponses.push(response.status());
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/?mode=command&arena=shieldwall&warriorArt=spearman&renderer=webgl');
    await expect(
      page.getByText('Norse spearman preview · drag to orbit · scroll to zoom'),
    ).toBeVisible();
    await expect(page.getByLabel('Inspect warrior')).toHaveValue('reed-wall-1', {
      timeout: 45_000,
    });

    const projection = page.locator('output[data-entity-id="reed-wall-1"]');
    await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
    await expect(projection).toHaveAttribute('data-warrior-art', 'green-pike', { timeout: 60_000 });
    await expect.poll(() => assetResponses).toEqual([200]);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    await canvas.screenshot({ path: test.info().outputPath('spearman-close.png') });

    await page.getByLabel('Inspect warrior').selectOption('reed-wall-2');
    const other = page.locator('output[data-entity-id="reed-wall-2"]');
    await expect(other).toHaveAttribute('data-warrior-detail', 'high');
    await expect(other).toHaveAttribute('data-warrior-art', 'green-pike');
    await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
    await page.getByRole('button', { name: 'Focus group' }).click();
    await canvas.screenshot({ path: test.info().outputPath('spearman-formation.png') });

    await expect(page.getByRole('link', { name: 'Restart shieldwall drill' })).toHaveAttribute(
      'href',
      /arena=shieldwall.*warriorArt=spearman/,
    );
  });
});

test('loads Green Pike during close inspection in a regular 12v12 skirmish', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1640, height: 1080 });
  let releaseAsset!: () => void;
  const assetGate = new Promise<void>((resolve) => {
    releaseAsset = resolve;
  });
  let assetRequests = 0;
  await page.route(`**${greenPikeAsset}`, async (route) => {
    assetRequests += 1;
    await assetGate;
    await route.continue();
  });
  const inspect = page.getByLabel('Inspect warrior');
  const spearman = page.locator('output[data-entity-id="reed-wall-1"]');
  const close = page.getByRole('button', { name: 'Close inspection' });
  try {
    await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
    await inspect.selectOption('reed-wall-1', { timeout: 45_000 });
    await page.getByRole('button', { name: 'Overlook' }).click();
    await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');
    expect(assetRequests).toBe(0);

    await close.click();
    await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');
    await expect.poll(() => assetRequests).toBe(1);
  } finally {
    releaseAsset();
  }
  await expect(spearman).toHaveAttribute('data-warrior-detail', 'high', { timeout: 60_000 });
  await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');
  await inspect.selectOption('reed-wall-5');
  await close.click();
  const leader = page.locator('output[data-entity-id="reed-wall-5"]');
  await expect(leader).toHaveAttribute('data-warrior-detail', 'high');
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-pike');
  await expect(page.locator('[data-friendly-cloaks]')).toHaveAttribute('data-friendly-cloaks', '2');
  expect(assetRequests).toBe(1);
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: test.info().outputPath('green-pike-line-close.png'),
  });
});

test('keeps a fitted fallback and its spear when both Green Pike assets fail', async ({ page }) => {
  test.setTimeout(120_000);
  const assetResponses: number[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === greenPikeAsset) assetResponses.push(response.status());
  });
  await page.route(`**${greenPikeAsset}`, (route) => route.fulfill({ status: 404 }));
  await page.route('**/assets/green-pike-low.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto('/?mode=command&arena=shieldwall&renderer=webgl');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1', { timeout: 45_000 });
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect.poll(() => assetResponses).toEqual([404]);
  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low', { timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-sword');
  await expect
    .poll(() => visibleWarriorMeshes(page, 'reed-wall-1', ['Spear', 'Sword']))
    .toEqual(['Spear']);
});

test('keeps the fitted body and updates the meshes when a spear is dropped and picked up', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=weapon-pickup&renderer=webgl');
  const inspect = page.getByLabel('Inspect warrior');
  const close = page.getByRole('button', { name: 'Close inspection' });
  await inspect.selectOption('reed-stance-defender-1', { timeout: 45_000 });
  await close.click();
  const defender = page.locator('output[data-entity-id="reed-stance-defender-1"]');
  await expect(defender).toHaveAttribute('data-warrior-art', 'green-pike', { timeout: 45_000 });
  await expect
    .poll(() => visibleWarriorMeshes(page, 'reed-stance-defender-1', ['Spear']))
    .toEqual(['Spear']);

  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  await commands.getByRole('button', { name: 'Drop weapon', exact: true }).click();
  await advanceBattleToTick(page, 1, '1×');
  const weapons = page.getByRole('list', { name: 'Visible weapons on the ground' });
  const groundSpear = weapons.getByRole('listitem');
  await expect(groundSpear).toHaveCount(1);
  await expect(groundSpear).toContainText('Norse spear');
  const groundWeaponId = await groundSpear.getAttribute('data-ground-weapon-id');
  if (!groundWeaponId) throw new Error('The dropped spear has no ground weapon ID.');
  await expect(defender).toHaveAttribute('data-warrior-art', 'green-pike');
  await expect(defender).toHaveAttribute('data-warrior-detail', 'high');
  await expect
    .poll(() => visibleWarriorMeshes(page, 'reed-stance-defender-1', ['Spear']))
    .toEqual([]);

  await page.getByLabel('Selected group').selectOption('reed-stance-reserve');
  await inspect.selectOption('reed-stance-reserve-1');
  await close.click();
  const reserve = page.locator('output[data-entity-id="reed-stance-reserve-1"]');
  await expect(reserve).toHaveAttribute('data-warrior-detail', 'high');
  await expect(reserve).toHaveAttribute('data-warrior-art', 'green-sword');
  await expect(reserve).toHaveAttribute('data-weapon-kind', 'sword');
  await expect
    .poll(() => visibleWarriorMeshes(page, 'reed-stance-reserve-1', ['Sword', 'Spear']))
    .toEqual([]);
  await expect(page.getByLabel('Weapon to pick up')).toHaveValue(groundWeaponId);
  const pickup = commands.getByRole('button', { name: 'Pick up weapon', exact: true });
  await expect(pickup).toBeEnabled();
  await pickup.click();
  await expect(groundSpear).toHaveAttribute('data-ground-weapon-id', groundWeaponId);
  await advanceBattleToTick(page, 2, '1×');
  await expect(groundSpear).toHaveAttribute('data-ground-weapon-id', groundWeaponId);
  await advanceBattleToTick(page, 19, '1×');
  await expect(weapons).toHaveCount(0);
  await expect(reserve).toHaveAttribute('data-warrior-detail', 'high');
  await expect(reserve).toHaveAttribute('data-warrior-art', 'green-pike');
  await expect(reserve).toHaveAttribute('data-weapon-kind', 'spear');
  await expect
    .poll(() => visibleWarriorMeshes(page, 'reed-stance-reserve-1', ['Sword', 'Spear']))
    .toEqual(['Spear']);
});

async function openSkirmishPreview(page: Page) {
  const assetResponses: number[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === greenPikeAsset) assetResponses.push(response.status());
  });

  await page.setViewportSize({ width: 1640, height: 1080 });
  await page.goto('/?mode=command&arena=skirmish&warriorArt=spearman&renderer=webgl');
  await expect(
    page.getByText('Norse spearman preview · drag to orbit · scroll to zoom'),
  ).toBeVisible();
  await expect(page.getByLabel('Inspect warrior')).toHaveValue('reed-wall-1', { timeout: 45_000 });

  const projection = page.locator('output[data-entity-id="reed-wall-1"]');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(projection).toHaveAttribute('data-warrior-art', 'green-pike', { timeout: 60_000 });
  await expect.poll(() => assetResponses).toEqual([200]);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  return { projection, canvas };
}

async function captureSkirmishAngles(
  page: Page,
  projection: Locator,
  canvas: Locator,
  angles: readonly string[],
) {
  const anglePicker = page.getByLabel('Warrior angle');
  for (const angle of angles) {
    await anglePicker.selectOption(angle);
    await expect(projection).toHaveAttribute('data-warrior-art', 'green-pike');
    await canvas.screenshot({ path: test.info().outputPath(`skirmish-${angle}.png`) });
  }
}

test.describe(() => {
  // Keep the inspection viewport while reducing the software-rendered capture cost.
  test.use({ deviceScaleFactor: 0.6 });
  test.describe.configure({ timeout: 240_000 });

  test('shows the Norse spearman and its close angles in the 12v12 skirmish', async ({ page }) => {
    const { projection, canvas } = await openSkirmishPreview(page);
    await canvas.screenshot({ path: test.info().outputPath('skirmish-close.png') });
    await captureSkirmishAngles(page, projection, canvas, ['face', 'grip', 'front']);
  });

  test('shows the Norse spearman equipment and rear angles in the 12v12 skirmish', async ({
    page,
  }) => {
    const { projection, canvas } = await openSkirmishPreview(page);
    await captureSkirmishAngles(page, projection, canvas, ['spear', 'shield', 'back']);
  });

  test('keeps the Norse spearman preview through a march in the 12v12 skirmish', async ({
    page,
  }) => {
    const { projection, canvas } = await openSkirmishPreview(page);
    await page.getByRole('button', { name: 'Focus group' }).click();
    await canvas.screenshot({ path: test.info().outputPath('skirmish-formation.png') });

    await page.getByLabel('Destination X').fill('0');
    await page.getByLabel('Destination Z').fill('10');
    await page.getByRole('button', { name: 'Withdraw facing held' }).click();
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(projection).toHaveAttribute('data-pose-clip', 'GuardMarch', { timeout: 30000 });
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Close inspection' }).click();
    await expect(projection).toHaveAttribute('data-warrior-art', 'green-pike');
    await canvas.screenshot({ path: test.info().outputPath('skirmish-march.png') });
    await expect(page.getByRole('link', { name: 'Restart 12v12' })).toHaveAttribute(
      'href',
      /arena=skirmish.*warriorArt=spearman/,
    );
  });
});
