import { expect, test, type Page } from '@playwright/test';

const GROUND_WALKER = 'reed-ground-walker';
const STAIR_WALKER = 'reed-stair-walker';

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function expectSelectedGroup(page: Page, groupId: string) {
  const selected = page.getByLabel('Selected group');
  await expect
    .poll(
      async () => {
        const error = page.locator('.command-preview__error');
        if (await error.isVisible()) throw new Error((await error.textContent()) ?? 'Worker error');
        return selected.inputValue();
      },
      { timeout: 45_000 },
    )
    .toBe(groupId);
}

async function issueMove(
  page: Page,
  groupId: string,
  surfaceId: 'ground' | 'raised-platform',
  x = '0',
  z = '0',
) {
  await page.getByLabel('Selected group').selectOption(groupId);
  await page.getByLabel('Destination level').selectOption(surfaceId);
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Preview route' }).click();
  const route = page.locator('.command-preview__route-status');
  await expect(route).toHaveAttribute('data-destination-surface', surfaceId);
  await expect(route).toHaveAttribute('data-destination-y', surfaceId === 'ground' ? '0' : '3');
  await expect(route).toContainText('Three-dimensional route estimate');
  const sceneRoute = page.locator('[data-route-preview-scene]');
  await expect(sceneRoute).toHaveAttribute('data-endpoint-surface', surfaceId);
  await expect(sceneRoute).toHaveAttribute('data-endpoint-y', surfaceId === 'ground' ? '0' : '3');
  await page.getByRole('button', { name: 'Issue move' }).click();
}

test('moves two Reed walkers to the same horizontal point on separate levels', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=raised-deck&renderer=webgl');
  await expect(page.getByText('Raised Deck · Overlapping destinations')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Raised Deck guidance' })).toContainText(
    'Two levels, one horizontal destination',
  );
  await expectSelectedGroup(page, GROUND_WALKER);
  const visual = page.locator('[data-walkable-platforms]');
  await expect(visual).toHaveAttribute('data-walkable-platforms', '1');
  await expect(visual).toHaveAttribute('data-walkable-stairs', '1');
  await expect(visual).toHaveAttribute('data-walkable-meshes', '12');
  await expect(visual).toHaveAttribute('data-walkable-pickable-meshes', '1');
  await expect(visual).toHaveAttribute('data-raised-surface-id', 'raised-platform');
  await expect(visual).toHaveAttribute('data-raised-elevation-meters', '3');
  await expect(page.getByRole('button', { name: 'Engage nearby' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rally group' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Shoot visible targets' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hold position' })).toBeVisible();
  await expect(page.getByText('Manage groups', { exact: true })).toBeHidden();

  await issueMove(page, GROUND_WALKER, 'ground');
  await issueMove(page, STAIR_WALKER, 'raised-platform');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();

  const selected = page.getByLabel('Selected group');
  await selected.selectOption(GROUND_WALKER);
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 120_000 });
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 0.00 m');
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await selected.selectOption(STAIR_WALKER);
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 120_000 });
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 3.00 m');
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const projection = page.locator('[data-camera-y]');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-entity-id', STAIR_WALKER);
  const raisedCameraY = Number(await projection.getAttribute('data-camera-y'));
  await selected.selectOption(GROUND_WALKER);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-entity-id', GROUND_WALKER);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(raisedCameraY - 2.5);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(2.5);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-x')))
    .toBeGreaterThan(4);
  expect(errors).toEqual([]);
});

test('right-clicking the deck resolves its surface and Restart clears the drill', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=raised-deck&renderer=webgl');
  await expectSelectedGroup(page, GROUND_WALKER);
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  await battlefield.scrollIntoViewIfNeeded();
  const bounds = await battlefield.boundingBox();
  if (!bounds) throw new Error('Raised Deck canvas has no bounds');
  const visual = page.locator('[data-raised-x-ratio]');
  await expect(visual).toHaveAttribute('data-raised-x-ratio', /\d/);
  await expect(visual).toHaveAttribute('data-raised-y-ratio', /\d/);
  const xRatio = Number(await visual.getAttribute('data-raised-x-ratio'));
  const yRatio = Number(await visual.getAttribute('data-raised-y-ratio'));
  await page.mouse.click(bounds.x + bounds.width * xRatio, bounds.y + bounds.height * yRatio, {
    button: 'right',
  });
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform');
  const marker = page.locator('[data-surface-id]');
  await expect(marker).toHaveAttribute('data-surface-id', 'raised-platform');
  await expect(marker).toHaveAttribute('data-y', '3');
  await expect(page.getByRole('region', { name: 'Command lifecycle' })).toContainText(
    'on Raised platform',
  );

  await page.getByRole('link', { name: 'Restart Raised Deck' }).click();
  await expect(page).toHaveURL(/arena=raised-deck/);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await expect(page.getByRole('region', { name: 'Command lifecycle' })).toContainText(
    'No commands submitted',
  );
  expect(errors).toEqual([]);
});

test('queues and edits stops at one point on opposite sides of the raised deck', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const ready = { timeout: 60_000 };
  await page.goto('/?mode=command&arena=raised-deck&renderer=webgl');
  await expectSelectedGroup(page, GROUND_WALKER);
  await page.getByLabel('Selected group').selectOption(STAIR_WALKER);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const visual = page.locator('[data-raised-x-ratio]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  async function deckPoint() {
    await battlefield.scrollIntoViewIfNeeded();
    await expect(visual).toHaveAttribute('data-raised-x-ratio', /\d/);
    const bounds = await battlefield.boundingBox();
    if (!bounds) throw new Error('Raised Deck canvas has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await visual.getAttribute('data-raised-x-ratio')),
      y: bounds.y + bounds.height * Number(await visual.getAttribute('data-raised-y-ratio')),
    };
  }
  async function planStackedStops() {
    await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
    await page.getByLabel('Destination level').selectOption('raised-platform');
    await page.getByLabel('Destination X').fill('0');
    await page.getByLabel('Destination Z').fill('0');
    await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
    await expect(route).toHaveAttribute('data-endpoint-y', '3');
    await page.getByLabel('Destination level').selectOption('ground');
    await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
    await expect(route).toHaveAttribute('data-stop-count', '2');
    await expect(route).toHaveAttribute('data-endpoint-y', '0');
    await page.getByRole('button', { name: 'Issue route', exact: true }).click();
  }

  const firstDeckPick = await deckPoint();
  await page.mouse.click(firstDeckPick.x, firstDeckPick.y);
  await expect(lifecycle).toContainText(/Queue waypoint .* · Raised platform/);
  await expect(route).toHaveAttribute('data-endpoint-y', '3');
  const hold = page.getByRole('button', { name: 'Hold position', exact: true });
  await hold.click();
  await planStackedStops();
  const stackedDeckPick = await deckPoint();
  await page.mouse.move(stackedDeckPick.x, stackedDeckPick.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await page.mouse.click(stackedDeckPick.x, stackedDeckPick.y);
  const removal = lifecycle.getByRole('listitem').filter({ hasText: 'Remove waypoint' });
  await expect(removal.getByText('accepted', { exact: true })).toBeVisible();
  await expect(route).toHaveAttribute('data-stop-count', '1');
  await expect(route).toHaveAttribute('data-endpoint-surface', 'ground');

  await hold.click();
  await planStackedStops();
  await expect(metric(page, 'Battle tick')).toHaveText('0');

  const level = detail(page, 'Current level');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(level).toContainText('Stair', ready);
  await expect(level).toHaveText('Raised platform', ready);
  await expect(level).toContainText('Stair', ready);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
  await expect(level).toHaveText('Ground');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 0.00 m');
});

const GROUND_GROUP = 'reed-ground-group';
const DECK_GROUP = 'reed-platform-group';

test('matches two four-warrior Worker groups at one point on separate levels', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/?mode=command&arena=raised-deck-groups&renderer=webgl');
  await expect(page.getByText('Raised Deck · Overlapping formations')).toBeVisible();
  await expectSelectedGroup(page, GROUND_GROUP);
  await issueMove(page, GROUND_GROUP, 'ground');
  await issueMove(page, DECK_GROUP, 'raised-platform');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 3.00 m');
  await page.getByLabel('Selected group').selectOption(GROUND_GROUP);
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 0.00 m');
});

test('previews stair traffic and observes both groups’ partial and final supports from the Worker', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto('/?mode=command&arena=raised-deck-stair-exchange&renderer=webgl');
  await expectSelectedGroup(page, GROUND_GROUP);
  await issueMove(page, GROUND_GROUP, 'raised-platform');
  await expect(page.locator('.command-preview__route-status')).toContainText(
    'Single-file corridor',
  );

  await page.getByLabel('Selected group').selectOption(DECK_GROUP);
  await page.getByLabel('Destination level').selectOption('ground');
  await page.getByLabel('Destination X').fill('-2.35');
  await page.getByLabel('Destination Z').fill('-11.25');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByLabel('Selected group').selectOption(GROUND_GROUP);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toContainText('Stair', { timeout: 120_000 });
  await expect(detail(page, 'Current level')).toContainText('Ground');
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 140_000 });
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
  await page.getByLabel('Selected group').selectOption(DECK_GROUP);
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 140_000 });
  await expect(detail(page, 'Current level')).toHaveText('Ground');
});

test('plays the opt-in deck combat through the Worker', async ({ page }) => {
  test.setTimeout(110_000);
  await page.goto('/?mode=command&arena=raised-deck-combat&renderer=webgl');
  await expect(page.getByText('Raised Deck · Combat', { exact: true })).toBeVisible();
  await expectSelectedGroup(page, 'reed-deck-archer');
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
  await page.getByRole('button', { name: 'Shoot visible targets' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const ranged = page.getByRole('list', { name: 'Recent ranged events' });
  await expect(ranged).toContainText('Arrow released', { timeout: 55_000 });
  await expect(ranged).toContainText('hill-deck-guard');
});

test('enters the watchtower from ground and picks its fighting deck through the Worker', async ({
  page,
}) => {
  test.setTimeout(155_000);
  await page.goto('/?mode=command&arena=watchtower&renderer=webgl');
  await expect(
    page.getByText('Watchtower · Entrance and fighting deck', { exact: true }),
  ).toBeVisible();
  await expectSelectedGroup(page, 'reed-deck-archer');
  await issueMove(page, 'reed-deck-archer', 'ground');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.00 m · Y 0.00 m');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  await battlefield.scrollIntoViewIfNeeded();
  const bounds = await battlefield.boundingBox();
  if (!bounds) throw new Error('Watchtower canvas has no bounds');
  const visual = page.locator('[data-raised-x-ratio]');
  await expect(visual).toHaveAttribute('data-raised-x-ratio', /[0-9]/);
  const x = Number(await visual.getAttribute('data-raised-x-ratio'));
  const y = Number(await visual.getAttribute('data-raised-y-ratio'));
  await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y, {
    button: 'right',
  });
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform');
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '3');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('Raised platform', { timeout: 100_000 });
  await expect(detail(page, 'Movement')).toHaveText('arrived');
});

test('plays the Watchtower company with a two-warrior Worker order', async ({ page }) => {
  test.setTimeout(155_000);
  await page.goto('/?mode=command&arena=watchtower-companies&renderer=webgl');
  await expect(page.getByText('Watchtower · Company combat', { exact: true })).toBeVisible();
  await expectSelectedGroup(page, 'reed-deck-archer');
  await expect(page.getByRole('button', { name: 'Rally group' })).toBeVisible();
  await issueMove(page, 'reed-deck-archer', 'raised-platform', '-0.75');
  await expect(page.locator('.command-preview__route-status')).toContainText(
    'Single-file corridor',
  );
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toContainText('Stair', { timeout: 100_000 });
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 100_000 });
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
});

test('presents a continuous ramp and picks the destination platform in the Worker', async ({
  page,
}) => {
  test.setTimeout(155_000);
  await page.goto('/?mode=command&arena=raised-deck-ramp&renderer=webgl');
  await expect(page.getByText('Raised Deck · Ramp approach', { exact: true })).toBeVisible();
  await expectSelectedGroup(page, GROUND_WALKER);
  await page.getByLabel('Selected group').selectOption(STAIR_WALKER);
  const visual = page.locator('[data-walkable-ramps]');
  await expect(visual).toHaveAttribute('data-walkable-ramps', '1');
  await expect(visual).toHaveAttribute('data-walkable-stairs', '0');
  await expect(visual).toHaveAttribute('data-walkable-meshes', '2');
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  await battlefield.scrollIntoViewIfNeeded();
  const bounds = await battlefield.boundingBox();
  if (!bounds) throw new Error('Raised Deck canvas has no bounds');
  await expect(visual).toHaveAttribute('data-raised-x-ratio', /[0-9]/);
  const x = Number(await visual.getAttribute('data-raised-x-ratio'));
  const y = Number(await visual.getAttribute('data-raised-y-ratio'));
  await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y, {
    button: 'right',
  });
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform');
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '3');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('Ramp');
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
});

test('reads the rock shelter below, picks its upper shelf, and climbs in the Worker', async ({
  page,
}) => {
  test.setTimeout(155_000);
  await page.goto('/?mode=command&arena=split-rock-shelter&renderer=webgl');
  await expect(page.getByText('Split Rock Shelter', { exact: true }).last()).toBeVisible();
  await expectSelectedGroup(page, GROUND_WALKER);
  const visual = page.locator('[data-walkable-rock]');
  await expect(visual).toHaveAttribute('data-walkable-rock', 'true');
  await expect(visual).toHaveAttribute('data-walkable-ramps', '1');
  await issueMove(page, GROUND_WALKER, 'ground', '0', '0.6');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 0.60 m · Y 0.00 m');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const projection = page.locator('[data-camera-y]');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-entity-id', GROUND_WALKER);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(2.5);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-z')))
    .toBeGreaterThan(3);
  await expect
    .poll(async () => Math.abs(Number(await projection.getAttribute('data-camera-x'))))
    .toBeLessThan(0.5);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByLabel('Selected group').selectOption(STAIR_WALKER);
  const battlefield = page.getByRole('region', { name: 'Battlefield view' });
  await battlefield.scrollIntoViewIfNeeded();
  await expect(visual).toHaveAttribute('data-raised-x-ratio', /[0-9]/);
  const bounds = await battlefield.boundingBox();
  if (!bounds) throw new Error('Split Rock Shelter canvas has no bounds');
  const x = Number(await visual.getAttribute('data-raised-x-ratio'));
  const y = Number(await visual.getAttribute('data-raised-y-ratio'));
  await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y, {
    button: 'right',
  });
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform');
  await expect(page.locator('[data-surface-id]')).toHaveAttribute('data-y', '3');
  const engage = page.getByRole('button', { name: 'Engage nearby', exact: true });
  await expect(engage).toBeEnabled();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('Ramp');
  await expect(engage).toBeDisabled();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Current level')).toHaveText('Upper rock shelf', { timeout: 100_000 });
  await expect(engage).toBeEnabled();
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-entity-id', STAIR_WALKER);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeGreaterThan(3);
});
