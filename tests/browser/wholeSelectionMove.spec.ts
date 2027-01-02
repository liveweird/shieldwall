import { expect, test, type Locator, type Page } from './battlefieldTest.js';

const commanderGroup = 'reed-command-post';
const recipientGroup = 'reed-drill-line';

async function selectGroupPair(
  page: Page,
  firstGroup: readonly [groupId: string, warriorId: string],
  secondGroup: readonly [groupId: string, warriorId: string],
) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const groups = page.getByLabel('Selected group');
  const projection = page.locator('[data-camera-z]');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');

  async function project(groupId: string, warriorId: string) {
    await groups.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    const x = Number(await projection.getAttribute('data-x-ratio'));
    const y = Number(await projection.getAttribute('data-y-ratio'));
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    return { x, y };
  }

  const first = await project(firstGroup[0], firstGroup[1]);
  const second = await project(secondGroup[0], secondGroup[1]);
  await canvas.press('Escape');
  await expect(groups).toHaveValue('');
  const x = (ratio: number) => bounds.x + ratio * bounds.width;
  const y = (ratio: number) => bounds.y + ratio * bounds.height;
  await page.mouse.move(x(Math.min(first.x, second.x)) - 12, y(Math.min(first.y, second.y)) - 12);
  await page.mouse.down();
  await page.mouse.move(x(Math.max(first.x, second.x)) + 12, y(Math.max(first.y, second.y)) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  return { canvas, point: { x, y }, second };
}

async function projectGround(page: Page, position: { x: number; y: number; z: number }) {
  return page.evaluate(async ({ x, y, z }) => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) throw new Error('Missing Babylon resource');
    const { EngineStore, Matrix, Vector3 } = (await import(
      source
    )) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const camera = scene?.activeCamera;
    if (!scene || !camera) throw new Error('Missing tactical camera');
    const { width, height } = scene.getEngine().getRenderingCanvas()!;
    const projected = Vector3.Project(
      new Vector3(x, y, z),
      Matrix.Identity(),
      scene.getTransformMatrix(),
      camera.viewport.toGlobal(width, height),
    );
    return { x: projected.x / width, y: projected.y / height };
  }, position);
}

async function expectNoMovePointer(page: Page, canvas: Locator, ground: { x: number; y: number }) {
  await page.mouse.move(ground.x, ground.y);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await expect
    .soft(canvas)
    .not.toHaveAttribute('data-pointer-action', 'waypoint', { timeout: 1_000 });
}

test('blocks battlefield Move for a selection containing a remote group', async ({ page }) => {
  await page.goto('/?mode=command&arena=voice-yard&renderer=webgl');
  const groups = page.getByLabel('Selected group');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const channel = page.getByRole('region', { name: 'Voice order channel' });
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  const { canvas, point } = await selectGroupPair(
    page,
    [commanderGroup, 'reed-voice-commander'],
    [recipientGroup, 'reed-line-leader'],
  );
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription('Order remote groups individually.');
  const previousX = await destinationX.inputValue();
  const previousZ = await destinationZ.inputValue();
  const ground = { x: point.x(0.5) - 60, y: point.y(0.5) + 40 };
  await expectNoMovePointer(page, canvas, ground);
  await page.mouse.click(ground.x, ground.y);
  await expect.soft(destinationX).toHaveValue(previousX, { timeout: 1_000 });
  await expect.soft(destinationZ).toHaveValue(previousZ, { timeout: 1_000 });
  await page.mouse.click(ground.x + 25, ground.y, { button: 'right' });
  await expect.soft(destinationX).toHaveValue(previousX, { timeout: 1_000 });
  await expect.soft(destinationZ).toHaveValue(previousZ, { timeout: 1_000 });
  await expect(lifecycle).toContainText('No commands submitted', { timeout: 1_000 });

  await groups.selectOption(recipientGroup);
  await page.mouse.move(ground.x, ground.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  await page.mouse.click(ground.x, ground.y);
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  await expect(draft.getByRole('listitem')).toHaveCount(1);
  await expect(lifecycle).toContainText('No commands submitted');
  await expect(channel.getByText('Holding position', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Issue route' }).click();
  await expect(channel.locator('[data-delivery-status="pending"]')).toBeVisible();
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(channel.locator('[data-delivery-status="delivered"]')).toBeVisible();
});

test('blocks battlefield Move during pending boarding and after passengers board', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=ferry&ferry-layout=occupied&renderer=webgl');
  const ferry = page.getByRole('status', { name: 'Ferry transfer status' });
  const groups = page.getByLabel('Selected group');
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const play = page.getByRole('button', { name: '4×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  await expect(ferry).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  await groups.selectOption('reed-ferry-crew');
  await destinationX.fill('0');
  await destinationZ.fill('8');
  await move.click();
  await play.click();
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
  );
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Board ferry', exact: true }).click();
  const boarding = orders.filter({ hasText: /Board .* reed-ferry-crew/ });
  await expect(boarding.getByText('accepted', { exact: true })).toBeVisible();
  await expect(ferry).toHaveAttribute('data-transfer-phase', 'empty');
  await expect(orders).toHaveCount(2);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  const passenger = ['reed-ferry-crew', 'reed-passenger-1'] as const;
  const landingGuard = ['reed-landing-guard', 'reed-guard-1'] as const;
  const pending = await selectGroupPair(page, passenger, landingGuard);
  const board = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Board ferry', exact: true });
  await expect(board).toBeDisabled();
  await expect(board).toHaveAccessibleDescription('Select one group to use the ferry.');
  await board.press('Enter');
  const pendingGround = {
    x: pending.point.x(pending.second.x) - 48,
    y: pending.point.y(pending.second.y) - 20,
  };
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription('Wait for the ferry transfer order to start.');
  await expectNoMovePointer(page, pending.canvas, pendingGround);
  await page.mouse.click(pendingGround.x, pendingGround.y);
  await page.mouse.click(pendingGround.x, pendingGround.y, { button: 'right' });
  await expect(destinationX).toHaveValue('0');
  await expect(destinationZ).toHaveValue('8');
  await expect(orders).toHaveCount(2);

  await play.click();
  await expect(ferry).toHaveAttribute('data-transfer-phase', 'aboard');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(orders).toHaveCount(2);

  const { canvas, point, second: guard } = await selectGroupPair(page, passenger, landingGuard);
  const disembark = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Disembark', exact: true });
  await expect(disembark).toBeDisabled();
  await expect(disembark).toHaveAccessibleDescription('Select one group to use the ferry.');
  const cross = page.getByRole('button', { name: 'Cross to other landing', exact: true });
  const cancel = page.getByRole('button', { name: 'Cancel transfer', exact: true });
  await expect(cross).toHaveCount(0);
  await expect(cancel).toHaveCount(0);
  await expect(ferry).toHaveText('Passengers aboard. Select one group to use the ferry.');
  await disembark.press('Enter');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(
    'Disembark the selected groups to give this order.',
  );
  const ground = { x: point.x(guard.x) - 48, y: point.y(guard.y) - 20 };
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await expect(destinationX).toHaveValue('0');
  await expect(destinationZ).toHaveValue('8');
  await expect(orders).toHaveCount(2);

  await groups.selectOption('reed-landing-guard');
  await page.mouse.move(ground.x, ground.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  await page.mouse.click(ground.x, ground.y);
  await expect(orders).toHaveCount(3);
  await expect(orders.first()).toContainText(/Queue waypoint .* · reed-landing-guard/);
  await expect(ferry).toHaveAttribute('data-transfer-phase', 'aboard');
});

test('blocks adding a stop across a selected withdrawal and allows replacing both routes', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  const groups = page.getByLabel('Selected group');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  await groups.selectOption('reed-wall');
  await destinationX.fill('-4');
  await destinationZ.fill('10');
  await page.getByRole('button', { name: 'Withdraw facing held', exact: true }).click();
  const withdraw = orders.filter({ hasText: 'Withdraw to X -4, Z 10 · reed-wall' });
  await expect(withdraw.getByText('accepted', { exact: true })).toBeVisible();
  await expect(orders).toHaveCount(1);

  const { canvas, point } = await selectGroupPair(
    page,
    ['reed-wall', 'reed-wall-1'],
    ['reed-reserve', 'reed-reserve-1'],
  );
  const ground = { x: point.x(0.5) - 60, y: point.y(0.5) + 32 };
  await expect(move).toBeEnabled();
  await expect(page.locator('.command-preview__field-hints')).toContainText(
    'Move cannot be queued during a charge or withdrawal. Right-click ground to replace the route.',
  );
  await expectNoMovePointer(page, canvas, ground);
  await page.mouse.click(ground.x, ground.y);
  await expect(destinationX).toHaveValue('-4');
  await expect(destinationZ).toHaveValue('10');
  await expect(orders).toHaveCount(1);

  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await expect(orders).toHaveCount(3);
  await expect(
    orders.filter({ hasText: /Move to .* · reed-wall/ }).getByText('accepted', { exact: true }),
  ).toBeVisible();
  await expect(
    orders.filter({ hasText: /Move to .* · reed-reserve/ }).getByText('accepted', { exact: true }),
  ).toBeVisible();
});

test('blocks battlefield Move for both selected groups while a Split is pending', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  const groups = page.getByLabel('Selected group');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await groups.selectOption('reed-wall');
  await page.getByText('Manage groups', { exact: true }).click();
  await page.getByLabel('New group name').fill('scouts');
  await page.getByRole('checkbox', { name: /^reed-wall-2\b/ }).check();
  await page.getByRole('button', { name: 'Split selected members' }).click();
  const split = orders.filter({ hasText: /Split .* from reed-wall r1 .*scouts/ });
  await expect(split.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');

  const { canvas, point } = await selectGroupPair(
    page,
    ['reed-wall', 'reed-wall-1'],
    ['reed-reserve', 'reed-reserve-1'],
  );
  const previousX = await destinationX.inputValue();
  const previousZ = await destinationZ.inputValue();
  const ground = { x: point.x(0.5) - 60, y: point.y(0.5) + 32 };
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription('Wait for the selected group change to finish.');
  const fieldHints = page.locator('.command-preview__field-hints');
  await expect(fieldHints).toContainText('Wait for the selected group change to finish.');
  await expectNoMovePointer(page, canvas, ground);
  await page.mouse.click(ground.x, ground.y);
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await expect(destinationX).toHaveValue(previousX);
  await expect(destinationZ).toHaveValue(previousZ);
  await expect(orders).toHaveCount(1);
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(split.getByText('executed', { exact: true })).toBeVisible();
  await expect(orders).toHaveCount(1);
  await expect(move).toBeEnabled();
  await expect(fieldHints).not.toContainText('Wait for the selected group change to finish.');
});

test('blocks a shared Move when one formation would leave the arena', async ({ page }) => {
  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  const unavailable = 'A selected group’s destination is outside the arena.';
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  const { canvas, point } = await selectGroupPair(
    page,
    ['reed-wall', 'reed-wall-1'],
    ['reed-reserve', 'reed-reserve-1'],
  );
  await destinationX.fill('18');
  await destinationZ.fill('10');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(unavailable);
  await move.press('Enter');
  await expect(orders).toHaveCount(0);

  const ground = await projectGround(page, { x: 18, y: 0, z: 10 });
  await page.mouse.move(point.x(ground.x), point.y(ground.y));
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  for (const button of ['left', 'right'] as const) {
    await page.mouse.click(point.x(ground.x), point.y(ground.y), { button });
    await expect(page.locator('.command-preview__field-hints')).toContainText(unavailable);
    await expect(orders).toHaveCount(0);
  }
  await expect(destinationX).toHaveValue('18');
  await destinationX.fill('14');
  await expect(page.locator('.command-preview__field-hints')).not.toContainText(unavailable);
  await expect(move).toBeEnabled();
  await move.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(lifecycle).toContainText('Move to X 11');
  await expect(lifecycle).toContainText('Move to X 17');
});

async function selectFordPair(page: Page) {
  await page.goto('/?mode=command&arena=ford&renderer=webgl');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  return selectGroupPair(page, ['reed-wall', 'reed-wall-1'], ['reed-reserve', 'reed-reserve-1']);
}

const blockedFormation = 'A selected group’s destination is in impassable terrain.';

test('blocks shared Ford Move when a formation slot would be in deep water', async ({ page }) => {
  const { point } = await selectFordPair(page);
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const orders = page.getByRole('region', { name: 'Command lifecycle' });
  const destinationX = page.getByLabel('Destination X');
  const hints = page.locator('.command-preview__field-hints');
  await destinationX.fill('3');
  await page.getByLabel('Destination Z').fill('0');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(blockedFormation);
  await move.press('Enter');
  await expect(orders.getByRole('listitem')).toHaveCount(0);

  const shallows = await projectGround(page, { x: 3, y: -0.37, z: 0 });
  for (const button of ['right', 'left'] as const) {
    await page.mouse.click(point.x(shallows.x), point.y(shallows.y), { button });
    await expect(hints).toContainText(blockedFormation);
    await expect(orders.getByRole('listitem')).toHaveCount(0);
  }
  await expect(destinationX).toHaveValue('3');
  await destinationX.fill('0');
  await expect(hints).not.toContainText(blockedFormation);
  await expect(move).toBeEnabled();
  await move.click();
  await expect(orders.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(orders).toContainText('Move to X -3, Z -2');
  await expect(orders).toContainText('Move to X 3, Z 2');
});

test('uses the facing at the prior queued stop for a shared Ford waypoint', async ({ page }) => {
  const { canvas, point } = await selectFordPair(page);
  const orders = page.getByRole('region', { name: 'Command lifecycle' });
  const hints = page.locator('.command-preview__field-hints');
  const dryStop = await projectGround(page, { x: -8, y: 0.28, z: 14 });
  const east = await projectGround(page, { x: -3, y: 0.28, z: 14 });
  await page.keyboard.down('Shift');
  await page.mouse.move(point.x(dryStop.x), point.y(dryStop.y));
  await page.mouse.down();
  await page.mouse.move(point.x(east.x), point.y(east.y), { steps: 6 });
  await expect(canvas).toHaveAttribute('data-facing-gesture', '');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(orders.getByText('accepted', { exact: true })).toHaveCount(2);

  const shallows = await projectGround(page, { x: 3, y: -0.37, z: 0 });
  await page.mouse.click(point.x(shallows.x), point.y(shallows.y), { button: 'right' });
  await expect(hints).toContainText(blockedFormation);
  await expect(orders.getByRole('listitem')).toHaveCount(2);
  await page.mouse.click(point.x(shallows.x), point.y(shallows.y));
  await expect(orders.getByText('accepted', { exact: true })).toHaveCount(4);
  await expect(hints).not.toContainText(blockedFormation);
});
