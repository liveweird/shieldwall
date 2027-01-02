import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

async function selectWallAndReserve(page: Page) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const groups = page.getByLabel('Selected group');
  const projection = page.locator('[data-camera-z]');
  async function project(groupId: string, warriorId: string) {
    await groups.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }
  const wall = await project('reed-wall', 'reed-wall-1');
  const reserve = await project('reed-reserve', 'reed-reserve-1');
  await canvas.press('Escape');
  await expect(groups).toHaveValue('');
  await page.mouse.move(Math.min(wall.x, reserve.x) - 12, Math.min(wall.y, reserve.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(wall.x, reserve.x) + 12, Math.max(wall.y, reserve.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
}

test('withdraws two formations from the rail and holds their original facing', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?mode=command&arena=shieldwall&renderer=webgl');
  const groups = page.getByLabel('Selected group');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const withdraw = rail.getByRole('button', { name: 'Withdraw facing held', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const detail = (label: string) =>
    page.getByText(label, { exact: true }).locator('..').locator('dd');
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();

  await selectWallAndReserve(page);
  await expect(page.getByRole('button', { name: 'Withdraw facing held', exact: true })).toHaveCount(
    1,
  );
  await expect(withdraw.locator('svg[aria-hidden="true"]')).toBeVisible();
  await page.getByLabel('Destination X').fill('');
  await expect(withdraw).toBeDisabled();
  await expect(withdraw).toHaveAccessibleDescription('Enter destination coordinates.');
  await page.getByLabel('Destination X').fill('50');
  await page.getByLabel('Destination Z').fill('5.825');
  await expect(withdraw).toHaveAccessibleDescription(
    'A selected group’s destination is outside the arena.',
  );
  await page.getByLabel('Destination X').fill('3');
  await expect(withdraw).toBeEnabled();
  await withdraw.click();
  await expect(tick).toHaveText('0');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(lifecycle).toContainText('Withdraw to X 0, Z 4.65 · reed-wall');
  await expect(lifecycle).toContainText('Withdraw to X 6, Z 7 · reed-reserve');

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  for (const [groupId, position] of [
    ['reed-wall', 'X 0.00, Z 4.65 m'],
    ['reed-reserve', 'X 6.00, Z 7.00 m'],
  ] as const) {
    await groups.selectOption(groupId);
    await expect(detail('Movement')).toHaveText('arrived', ready);
    await expect(detail('Group position')).toHaveText(position);
    await expect(detail('Preferred formation')).toContainText('facing 180°');
  }
});

test('checks both observed formation footprints before a shared Ford withdrawal', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=ford&renderer=webgl');
  const overview = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overview).toBeEnabled(ready);
  await overview.click();
  await selectWallAndReserve(page);
  const withdraw = page.getByRole('button', { name: 'Withdraw facing held', exact: true });
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  await destinationX.fill('3');
  await destinationZ.fill('0');
  await expect(withdraw).toBeDisabled();
  await expect(withdraw).toHaveAccessibleDescription(
    'A selected group’s destination is in impassable terrain.',
  );
  await withdraw.press('Enter');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByRole('listitem')).toHaveCount(0);
  await destinationX.fill('-8');
  await destinationZ.fill('12');
  await expect(withdraw).toBeEnabled();
  await withdraw.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
});

test('replaces an active passage plan with a checked withdrawal', async ({ page }) => {
  await page.goto('/?mode=command&arena=cliff-hamlet&renderer=webgl');
  const phase = page.getByText('Formation phase', { exact: true }).locator('..').locator('dd');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('10');
  const advance = page.getByRole('button', { name: 'Issue move', exact: true });
  await expect(advance).toBeEnabled(ready);
  await advance.click();
  const resume = page.getByRole('button', { name: '1×', exact: true });
  await resume.click();
  await expect(phase).toHaveText('compressing', ready);
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(phase).toHaveText(/compressing|traversing|reforming/);
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-20');
  const withdraw = page.getByRole('button', { name: 'Withdraw facing held', exact: true });
  await expect(withdraw).toBeEnabled();
  await withdraw.click();
  const entry = lifecycle.getByRole('listitem').filter({ hasText: 'Withdraw to X 0, Z -20' });
  await expect(entry.getByText('accepted', { exact: true })).toBeVisible();
  await resume.click();
  await expect(entry.getByText('executed', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Active intent', { exact: true }).locator('..').locator('dd'),
  ).toHaveText('Withdraw to X 0, Z -20');
});
