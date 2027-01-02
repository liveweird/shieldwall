import { expect, test, type Locator, type Page } from './battlefieldTest.js';

test.use({ deviceScaleFactor: 2 });

async function openBattlefield(page: Page) {
  await page.goto('/?mode=command&renderer=webgl');
  const focus = page.getByRole('button', { name: 'Focus group' });
  await expect(focus).toBeEnabled({ timeout: 45_000 });
  const group = page.getByLabel('Selected group');
  await expect(group).toHaveValue('reed-line');
  await group.selectOption('reed-reserve');
  const projection = page.locator('[data-camera-z]');
  await expect(projection).toHaveAttribute('data-camera-z', /[\d.]+/);
  const overviewZ = await projection.getAttribute('data-camera-z');
  await focus.click();
  await expect.poll(() => projection.getAttribute('data-camera-z')).not.toBe(overviewZ);
  return page.getByLabel('Tactical battlefield', { exact: true });
}

async function offsetPoint(canvas: Locator, x: number, y: number) {
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  return { x: bounds.x + bounds.width / 2 + x, y: bounds.y + bounds.height / 2 + y };
}

type Point = { x: number; y: number };

async function shiftDrag(page: Page, start: Point, end: Point, duringDrag?: () => Promise<void>) {
  await page.mouse.move(start.x, start.y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await duringDrag?.();
  await page.mouse.up();
  await page.keyboard.up('Shift');
}

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

test('Shift-left drag queues a destination and facing for the selected group', async ({ page }) => {
  const canvas = await openBattlefield(page);
  const camera = page.locator('[data-camera-y]');
  const route = page.locator('[data-route-preview-scene]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(camera).toHaveAttribute('data-camera-x', /[\d.]+/);
  const cameraX = (await camera.getAttribute('data-camera-x'))!;

  await expect(page.getByRole('group', { name: 'Battlefield orders' })).toHaveCount(0);
  const anchor = await offsetPoint(canvas, 33, 24);
  await page.mouse.move(anchor.x, anchor.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  await shiftDrag(page, anchor, { x: anchor.x + 55, y: anchor.y - 20 }, async () => {
    await expect(canvas).toHaveAttribute('data-facing-gesture', '');
  });

  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle).toContainText(/face [\d.]+° on arrival/);
  await expect(camera).toHaveAttribute('data-camera-x', cameraX);
  await expect(route).toHaveAttribute('data-facing-arrow-count', '1');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-reserve');
});

test('plain clicks remove a pending waypoint and the installed destination selectively', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const canvas = await openBattlefield(page);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  const first = await offsetPoint(canvas, -68, 51);
  const middle = await offsetPoint(canvas, -4, 69);
  const last = await offsetPoint(canvas, 58, 46);
  await page.mouse.click(first.x, first.y);
  const firstX = await page.getByLabel('Destination X').inputValue();
  const firstZ = await page.getByLabel('Destination Z').inputValue();
  await page.mouse.click(middle.x, middle.y);
  await page.mouse.click(last.x, last.y);
  const lastX = await page.getByLabel('Destination X').inputValue();
  const lastZ = await page.getByLabel('Destination Z').inputValue();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3);
  await expect(route).toHaveAttribute('data-endpoint-x', lastX);

  await page.mouse.click(middle.x, middle.y);
  await expect(lifecycle).toContainText('Remove waypoint');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(4);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail(page, 'Active intent')).toHaveText(
    `Move to X ${firstX}, Z ${firstZ} · 1 waypoint queued`,
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const active = await offsetPoint(canvas, -68, 51);
  await page.mouse.click(active.x, active.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Active intent')).toHaveText(`Move to X ${lastX}, Z ${lastZ}`);
  await expect(detail(page, 'Movement')).toHaveText('arrived');
  await canvas.press('Escape');
  await expect(page.getByLabel('Selected group')).toHaveValue('');
});

test('clicks and Shift-left drags edit the explicit waypoint draft without issuing orders', async ({
  page,
}) => {
  const canvas = await openBattlefield(page);
  const draft = page.getByRole('list', { name: 'Planned waypoints' });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();

  const first = await offsetPoint(canvas, -28, 19);
  await page.mouse.click(first.x, first.y);
  await expect(draft.getByRole('listitem')).toHaveCount(1);
  const second = await offsetPoint(canvas, 33, 24);
  await shiftDrag(page, second, { x: second.x + 52, y: second.y - 20 }, async () => {
    await expect(canvas).toHaveAttribute('data-facing-gesture', '');
  });
  await expect(draft.getByRole('listitem')).toHaveCount(2);
  await expect(draft.getByRole('listitem').last()).toContainText(/Face [\d.]+°/);

  await page.mouse.click(first.x, first.y);
  await expect(draft.getByRole('listitem')).toHaveCount(1);
  await expect(draft.getByRole('listitem').first()).toContainText('Face');
  await expect(lifecycle).toContainText('No commands submitted');
});

test('a visible stop can be removed immediately after issuing a route', async ({ page }) => {
  const canvas = await openBattlefield(page);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
  const first = await offsetPoint(canvas, -42, 30);
  const second = await offsetPoint(canvas, 52, 33);
  await page.mouse.click(first.x, first.y);
  const firstX = await page.getByLabel('Destination X').inputValue();
  const firstZ = await page.getByLabel('Destination Z').inputValue();
  await page.mouse.click(second.x, second.y);
  const secondX = await page.getByLabel('Destination X').inputValue();
  await page.getByRole('button', { name: 'Issue route', exact: true }).click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-reserve');
  await expect(route).toHaveAttribute('data-endpoint-x', secondX);

  const marker = await offsetPoint(canvas, 52, 33);
  await page.mouse.move(marker.x, marker.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await page.mouse.click(marker.x, marker.y);
  await expect(lifecycle).toContainText('Remove waypoint', { timeout: 8000 });
  await expect(route).toHaveAttribute('data-endpoint-x', firstX);
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-reserve');
  const intent = detail(page, 'Active intent');
  const firstMove = `Move to X ${firstX}, Z ${firstZ}`;
  await intent.evaluate((element, expected) => {
    const pause = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control.');
    const observer = new MutationObserver(() => {
      if (element.textContent !== expected) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(element, { childList: true, characterData: true, subtree: true });
  }, firstMove);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(intent).toHaveText(firstMove);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const groups = page.getByLabel('Selected group');
  await groups.selectOption('reed-line');
  await groups.selectOption('reed-reserve');
  const lastStop = await offsetPoint(canvas, -42, 30);
  await page.mouse.click(lastStop.x, lastStop.y);
  await expect(lifecycle.getByText(/Remove waypoint/)).toHaveCount(2);
});

test('the yellow endpoint flag can remove a queued waypoint after reselection', async ({
  page,
}) => {
  const canvas = await openBattlefield(page);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const ground = await offsetPoint(canvas, -42, 30);
  await page.mouse.click(ground.x, ground.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);

  // The flag is above and to the side of the stop's ground ring in the focus view.
  const flag = await offsetPoint(canvas, -65, -29);
  await page.mouse.move(flag.x, flag.y);
  await page.mouse.down();
  await page.mouse.move(flag.x + 45, flag.y - 18, { steps: 4 });
  await page.mouse.up();
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);

  await canvas.press('Escape');
  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('');
  await groups.selectOption('reed-reserve');
  await page.mouse.move(flag.x, flag.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await page.mouse.click(flag.x, flag.y);
  await expect(lifecycle).toContainText('Remove waypoint');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
});

test('removes the same waypoint when it becomes active during a click', async ({ page }) => {
  const canvas = await openBattlefield(page);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const active = detail(page, 'Active intent');
  const first = await offsetPoint(canvas, -65, 50);
  const second = await offsetPoint(canvas, 75, 43);
  await page.mouse.click(first.x, first.y);
  const firstX = await page.getByLabel('Destination X').inputValue();
  const firstZ = await page.getByLabel('Destination Z').inputValue();
  await page.mouse.click(second.x, second.y);
  const secondX = await page.getByLabel('Destination X').inputValue();
  const secondZ = await page.getByLabel('Destination Z').inputValue();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(active).toHaveText(`Move to X ${firstX}, Z ${firstZ} · 1 waypoint queued`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(active).toHaveText(`Move to X ${firstX}, Z ${firstZ} · 1 waypoint queued`);

  const anchor = await offsetPoint(canvas, 75, 43);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.down();
  await page.keyboard.press('Space');
  await expect(active).toHaveText(`Move to X ${secondX}, Z ${secondZ}`);
  await page.mouse.up();
  await expect(lifecycle).toContainText('Remove waypoint');
  await expect(active).toHaveText('Holding position');
});

async function projectedPoint(
  canvas: Locator,
  projection: Locator,
  xAttribute: string,
  yAttribute: string,
): Promise<Point> {
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  await expect(projection).toHaveAttribute(xAttribute, /\d/);
  await expect(projection).toHaveAttribute(yAttribute, /\d/);
  return {
    x: bounds.x + bounds.width * Number(await projection.getAttribute(xAttribute)),
    y: bounds.y + bounds.height * Number(await projection.getAttribute(yAttribute)),
  };
}

test('box-selects two friendly groups and queues distinct destinations around the wall', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const groups = page.getByLabel('Selected group');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const marquee = page.locator('.shieldwall-battlefield__marquee');
  const overlook = page.getByRole('button', { name: 'Overlook' });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await expect(groups).toHaveValue('reed-line');
  await overlook.click();

  const projection = page.locator('[data-camera-z]');
  const groupPoint = async (groupId: string, warriorId: string) => {
    await groups.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    return projectedPoint(canvas, projection, 'data-x-ratio', 'data-y-ratio');
  };
  const boxSelect = async () => {
    const line = await groupPoint('reed-line', 'reed-1');
    const reserve = await groupPoint('reed-reserve', 'reed-9');
    await canvas.press('Escape');
    await expect(groups).toHaveValue('');

    await page.mouse.move(Math.min(line.x, reserve.x) - 16, Math.min(line.y, reserve.y) - 16);
    await page.mouse.down();
    await page.mouse.move(Math.max(line.x, reserve.x) + 16, Math.max(line.y, reserve.y) + 16, {
      steps: 6,
    });
    await expect(marquee).toBeVisible();
    await page.mouse.up();
    await expect(marquee).toBeHidden();
    await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  };

  await boxSelect();
  const overviewY = await projection.getAttribute('data-camera-y');
  await canvas.hover();
  await page.mouse.wheel(0, -180);
  await expect(projection).not.toHaveAttribute('data-camera-y', overviewY!);
  await boxSelect();
  const stop = await offsetPoint(canvas, 14, 96);
  await page.mouse.move(stop.x, stop.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  await page.mouse.click(stop.x, stop.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(lifecycle).toContainText(/Queue waypoint .*reed-line/);
  await expect(lifecycle).toContainText(/Queue waypoint .*reed-reserve/);
  await expect(tick).toHaveText('0');

  await canvas.press('Escape');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(2);
  await expect(groups).toHaveValue('');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const intent = detail(page, 'Active intent');
  await groups.selectOption('reed-line');
  await expect(intent).toHaveText(/^Move to X [\d.-]+, Z -[\d.]+$/);
  const lineDestination = await intent.textContent();
  await groups.selectOption('reed-reserve');
  await expect(intent).toHaveText(/^Move to X [\d.-]+, Z -[\d.]+$/);
  await expect(intent).not.toHaveText(lineDestination!);
});

test('clicks a visible enemy to queue an attack between ground stops', async ({ page }) => {
  await page.goto('/?mode=command&arena=duel&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const enemy = page.locator('[data-enemy-entity-id]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const close = page.getByRole('button', { name: 'Close inspection' });
  await expect(close).toBeEnabled({ timeout: 45_000 });
  await close.click();
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', 'hill-duelist-1');
  await expect(page.locator('[data-camera-y]')).toHaveAttribute('data-warrior-detail', 'high');

  const first = await offsetPoint(canvas, -96, 54);
  await page.mouse.click(first.x, first.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  const firstX = await page.getByLabel('Destination X').inputValue();
  const firstZ = await page.getByLabel('Destination Z').inputValue();

  const last = await offsetPoint(canvas, 140, 130);
  await page.mouse.move(last.x, last.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
  const target = await projectedPoint(canvas, enemy, 'data-enemy-x-ratio', 'data-enemy-y-ratio');
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');
  await page.mouse.click(target.x, target.y);
  await page.mouse.click(last.x, last.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3);
  await expect(lifecycle).toContainText('Queue attack on hill-duelist-1');
  await expect(lifecycle.getByText(/Queue waypoint X /)).toHaveCount(2);
  const lastX = await page.getByLabel('Destination X').inputValue();
  const lastZ = await page.getByLabel('Destination Z').inputValue();
  await expect(route).toHaveAttribute('data-endpoint-x', lastX);
  await expect(route).toHaveAttribute('data-endpoint-z', lastZ);
  // The route line also includes the origin and any detours. Check the actual stop markers.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const source = performance
          .getEntriesByType('resource')
          .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
        if (!source) return null;
        const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
        return (
          EngineStore.LastCreatedScene?.meshes
            .filter(
              (mesh) =>
                mesh.isEnabled() &&
                mesh.isVisible &&
                /^planned-(attack|waypoint)-\d+$/.test(mesh.name),
            )
            .map(({ name }) => name)
            .sort() ?? null
        );
      }),
    )
    .toEqual(['planned-attack-1', 'planned-waypoint-0', 'planned-waypoint-2']);
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(3);
  const intent = detail(page, 'Active intent');
  await expect(intent).toHaveText(`Move to X ${firstX}, Z ${firstZ} · 2 waypoints queued`);
  await expect(intent).toHaveText('Attack hill-duelist-1');
});

test('double-clicks a visible enemy to execute one Charge through the Worker', async ({ page }) => {
  await page.goto('/?mode=command&arena=infantry-charge&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const enemy = page.locator('[data-enemy-entity-id]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const trial = page.getByRole('region', { name: 'Charge Trial controls' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  await expect(close).toBeEnabled({ timeout: 45_000 });
  await close.click();
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', 'hill-charge-warrior');
  const target = await projectedPoint(canvas, enemy, 'data-enemy-x-ratio', 'data-enemy-y-ratio');
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');

  await page.mouse.dblclick(target.x, target.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle).toContainText('Charge hill-charge-warrior');
  await expect(lifecycle.getByText(/Queue attack on/)).toHaveCount(0);
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(trial.getByText(/Body hit at [23]\.[\d]+ m\/s/)).toBeVisible();
  await expect(lifecycle.getByText(/Queue attack on/)).toHaveCount(0);
});

test('rejects an unavailable Charge and preserves the order of a later Attack and Hold', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=duel&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const enemy = page.locator('[data-enemy-entity-id]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  await expect(close).toBeEnabled({ timeout: 45_000 });
  await close.click();
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', 'hill-duelist-1');
  const target = await projectedPoint(canvas, enemy, 'data-enemy-x-ratio', 'data-enemy-y-ratio');
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');

  await page.mouse.dblclick(target.x, target.y);
  await expect(
    page.getByText('Charge is unavailable for this selection.', { exact: true }),
  ).toBeVisible();
  await expect(lifecycle.getByRole('listitem')).toHaveCount(0);

  await page.mouse.click(target.x, target.y);
  await expect(lifecycle).toContainText('Queue attack on hill-duelist-1');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);

  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.click(target.x, target.y);
  await page.getByRole('button', { name: 'Hold position', exact: true }).evaluate((button) => {
    (button as HTMLButtonElement).click();
  });
  await page.clock.fastForward(350);
  const orders = lifecycle.getByRole('listitem');
  await expect(orders).toHaveCount(3);
  await expect(orders.first()).toContainText('Holding position');
  await expect(orders.nth(1)).toContainText('Queue attack on hill-duelist-1');
});

test('queues Attack across a selection only when both groups can add the order', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const selection = page.getByLabel('Selected group');
  const projection = page.locator('[data-camera-z]');
  const enemy = page.locator('[data-enemy-entity-id]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();

  async function boxSelect() {
    await selection.selectOption('reed-wall');
    await expect(projection).toHaveAttribute('data-entity-id', 'reed-wall-1');
    const wall = await projectedPoint(canvas, projection, 'data-x-ratio', 'data-y-ratio');
    await selection.selectOption('reed-reserve');
    await expect(projection).toHaveAttribute('data-entity-id', 'reed-reserve-1');
    const reserve = await projectedPoint(canvas, projection, 'data-x-ratio', 'data-y-ratio');
    await canvas.press('Escape');
    await expect(selection).toHaveValue('');
    await page.mouse.move(Math.min(wall.x, reserve.x) - 16, Math.min(wall.y, reserve.y) - 16);
    await page.mouse.down();
    await page.mouse.move(Math.max(wall.x, reserve.x) + 16, Math.max(wall.y, reserve.y) + 16, {
      steps: 6,
    });
    await page.mouse.up();
    await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  }

  await boxSelect();
  const target = await projectedPoint(canvas, enemy, 'data-enemy-x-ratio', 'data-enemy-y-ratio');
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');
  await page.mouse.click(target.x, target.y);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(lifecycle).toContainText(/Queue attack on hill-.* · reed-wall/);
  await expect(lifecycle).toContainText(/Queue attack on hill-.* · reed-reserve/);

  await selection.selectOption('reed-wall');
  await page.getByLabel('Destination X').fill('-4');
  await page.getByLabel('Destination Z').fill('10');
  await page.getByRole('button', { name: 'Withdraw facing held', exact: true }).click();
  await expect(lifecycle).toContainText('Withdraw to X -4, Z 10 · reed-wall');

  await boxSelect();
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const attack = commands.getByRole('button', { name: 'Attack', exact: true });
  await expect(attack).toBeDisabled();
  await expect(attack).toHaveAccessibleDescription(
    'Attack cannot be queued during a charge or withdrawal.',
  );
  await expect(commands.getByRole('button', { name: 'Charge', exact: true })).toBeEnabled();
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.click(target.x, target.y);
  await page.clock.fastForward(350);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(3);
});
