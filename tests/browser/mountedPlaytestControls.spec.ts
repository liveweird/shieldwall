import { expect, test } from '@playwright/test';

const drills = [
  {
    arena: 'mounted-horses&mounted-layout=open',
    group: 'reed-rider',
    action: 'Mount horse',
    horse: 'reed-mount-1',
    queued: 'Mount order queued. Choose 1× to start.',
    phaseAttribute: 'data-mount-phase',
    phase: 'mounted',
    followUp: 'Charge target',
  },
  {
    arena: 'draft-transport&draft-profile=carriage-v1&draft-load=loaded&draft-layout=grade',
    group: 'reed-draft',
    action: 'Harness horse',
    horse: 'draft-horse-1',
    queued: 'Harness order queued. Choose 1× to start.',
    phaseAttribute: 'data-harness-phase',
    phase: 'harnessed',
    followUp: 'Drive to marker',
  },
] as const;

const ready = { timeout: 45_000 };

test.use({ viewport: { width: 1366, height: 768 } });
test.describe.configure({ timeout: 90_000 });

for (const drill of drills) {
  const path = `/?mode=command&arena=${drill.arena}&renderer=webgl`;

  test(`shows ${drill.action} without scrolling and advances the ${drill.group} drill`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByLabel('Selected group')).toHaveValue(drill.group, ready);
    await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(drill.horse, ready);
    const action = page.getByRole('button', { name: drill.action, exact: true });
    await expect(action).toBeEnabled(ready);
    await expect(action).toBeInViewport({ ratio: 0.8, timeout: 5_000 });
    await action.click();
    await expect(page.getByText(drill.queued, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(page.locator(`[${drill.phaseAttribute}]`).first()).toHaveAttribute(
      drill.phaseAttribute,
      drill.phase,
      ready,
    );
    await expect(page.getByRole('button', { name: drill.followUp, exact: true })).toBeEnabled();
  });

  test(`issues and executes a single ground click for ${drill.group} before boarding`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByLabel('Selected group')).toHaveValue(drill.group, ready);
    const focus = page.getByRole('button', { name: 'Focus group', exact: true });
    await expect(focus).toBeEnabled(ready);
    await focus.click();

    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
    const start = await position.textContent();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The battlefield canvas has no bounds.');
    const point = { x: bounds.x + bounds.width * 0.56, y: bounds.y + bounds.height * 0.64 };
    await page.mouse.move(point.x, point.y);
    await expect(canvas).toHaveAttribute('data-pointer-action', /^(waypoint|move)$/);
    await page.mouse.click(point.x, point.y);

    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, {
      timeout: 5_000,
    });
    await expect(page.getByRole('list', { name: 'Planned waypoints' })).toHaveCount(0);
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, ready);
    await expect(position).not.toHaveText(start!, ready);
  });
}

test('previews open ground separately from the parked carriage and walks to it', async ({
  page,
}) => {
  await page.goto(
    '/?mode=command&arena=draft-transport&draft-profile=carriage-v1&draft-load=loaded&draft-layout=grade&renderer=webgl',
  );
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-draft', ready);
  const destinationX = page.getByLabel('Destination X');
  const destinationZ = page.getByLabel('Destination Z');
  const preview = page.getByRole('button', { name: 'Preview route', exact: true });
  const estimate = page.locator('.command-preview__route-status');

  await destinationX.fill('0');
  await destinationZ.fill('11.95');
  await preview.click();
  await expect(estimate).toContainText('Unreachable in known terrain');

  await destinationX.fill('4');
  await destinationZ.fill('9');
  await preview.click();
  await expect(estimate).toContainText('Formation-width route');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  await expect(position).toHaveText('X 4.00, Z 9.00 m', ready);
});

test('keeps the riding slot keyboard accessible as the mount order queues and executes', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl');
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const mount = commands.getByRole('button', { name: 'Mount horse', exact: true });
  const dismount = commands.getByRole('button', { name: 'Dismount', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const phase = page.locator('[data-mount-phase]');
  const rate = (name: string) => page.getByRole('button', { name, exact: true });

  await expect(mount).toBeEnabled(ready);
  await expect(mount.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(dismount).toHaveCount(0);
  await mount.focus();
  await page.keyboard.press('Enter');
  await expect(mount).toBeDisabled();
  await expect(mount).toBeFocused();
  await expect(mount).toHaveAccessibleDescription(/queued|pending/i);
  await expect(commands.locator('p')).toContainText(/queued|pending/i);
  await page.keyboard.press('Space');
  const mountOrders = lifecycle.getByRole('listitem').filter({ hasText: 'Mount reed-rider-1 on ' });
  await expect(mountOrders).toHaveCount(1);
  await expect(mountOrders.getByText('accepted', { exact: true })).toBeVisible();
  await expect(phase).toHaveAttribute('data-mount-phase', 'separate');

  await rate('1×').click();
  await expect(phase).toHaveAttribute('data-mount-phase', 'mounted', ready);
  await expect(mount).toHaveCount(0);
  await expect(dismount).toBeEnabled();
  await rate('Pause').click();
  await expect(rate('Pause')).toHaveAttribute('aria-pressed', 'true');
  await dismount.click();
  await expect(dismount).toBeDisabled();
  await expect(dismount).toHaveAccessibleDescription(/queued|pending/i);
  await rate('1×').click();
  await expect(phase).toHaveAttribute('data-mount-phase', 'separate', ready);
  await expect(dismount).toHaveCount(0);
  await expect(mount).toBeVisible();
});

test('gives both selected groups orders when facing is only supported on foot', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=mounted-ford&renderer=webgl');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(button('Mount horse')).toBeEnabled(ready);
  await button('Mount horse').click();
  await button('1×').click();
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  await button('Pause').click();
  await expect(button('Pause')).toHaveAttribute('aria-pressed', 'true');
  await button('Overlook').click();

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const group = page.getByLabel('Selected group');
  const projection = page.locator('[data-camera-z]');
  async function project(groupId: string, entityId: string) {
    await group.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', entityId);
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The battlefield canvas has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }
  const rider = await project('reed-rider', 'reed-rider-1');
  const foot = await project('reed-foot', 'reed-foot-1');
  await canvas.press('Escape');
  await expect(group).toHaveValue('');
  await page.mouse.move(Math.min(rider.x, foot.x) - 15, Math.min(rider.y, foot.y) - 15);
  await page.mouse.down();
  await page.mouse.move(Math.max(rider.x, foot.x) + 15, Math.max(rider.y, foot.y) + 15, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  await expect(commands.getByRole('button', { name: 'Issue move', exact: true })).toBeEnabled();
  await expect(commands.getByRole('button', { name: 'Hold position', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^(Mount horse|Dismount)$/ })).toHaveCount(0);

  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The battlefield canvas has no bounds.');
  const x = (rider.x + foot.x) / 2;
  const y = Math.min(bounds.y + bounds.height - 70, Math.max(rider.y, foot.y) + 50);
  await page.mouse.move(x, y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 55, y - 24, { steps: 6 });
  await expect(canvas).toHaveAttribute('data-facing-gesture', '');
  await page.mouse.up();
  await page.keyboard.up('Shift');

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const mountedMove = lifecycle
    .getByRole('listitem')
    .filter({ hasText: /Move to X .* · reed-rider r/ });
  const footWaypoint = lifecycle
    .getByRole('listitem')
    .filter({ hasText: /Queue waypoint X .*face .* on arrival · reed-foot r/ });
  await expect(mountedMove).not.toContainText('on arrival');
  await expect(mountedMove.getByText('accepted', { exact: true })).toBeVisible();
  await expect(footWaypoint.getByText('accepted', { exact: true })).toBeVisible();

  await commands.getByRole('button', { name: 'Hold position', exact: true }).click();
  for (const groupId of ['reed-rider', 'reed-foot']) {
    const hold = lifecycle
      .getByRole('listitem')
      .filter({ hasText: `Holding position · ${groupId} r` });
    await expect(hold.getByText('accepted', { exact: true })).toBeVisible();
  }

  await page.getByLabel('Destination X').fill('5');
  await page.getByLabel('Destination Z').fill('12');
  await commands.getByRole('button', { name: 'Issue move', exact: true }).click();
  const footMove = lifecycle
    .getByRole('listitem')
    .filter({ hasText: /Move to X .* · reed-foot r/ });
  await expect(footMove.getByText('accepted', { exact: true })).toBeVisible();
  await expect(mountedMove).toHaveCount(2);
  await expect(mountedMove.getByText('accepted', { exact: true })).toHaveCount(1);
});
