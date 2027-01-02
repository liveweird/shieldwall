import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { expect, test, type Page } from '@playwright/test';

async function moveFerryCrew(page: Page, destinationZ: number) {
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill(String(destinationZ));
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  await expect(position).toContainText(`Z ${destinationZ.toFixed(2)} m`, { timeout: 60_000 });
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('boards, crosses and returns the whole infantry group', async ({ page }) => {
  test.setTimeout(210_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry&renderer=webgl');
  await expect(page.getByText('Ferry drill · Clear landings')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Receiving landing' })).toHaveValue('clear');
  await expect
    .poll(async () =>
      Number(
        await page
          .locator('[data-terrain-water-triangles]')
          .getAttribute('data-terrain-water-triangles'),
      ),
    )
    .toBeGreaterThan(0);

  const status = page.getByRole('status', { name: 'Ferry transfer status' });
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  await moveFerryCrew(page, 8);

  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const board = rail.getByRole('button', { name: 'Board ferry', exact: true });
  const disembark = rail.getByRole('button', { name: 'Disembark', exact: true });
  const cross = rail.getByRole('button', { name: 'Cross to other landing', exact: true });
  const cancel = rail.getByRole('button', { name: 'Cancel transfer', exact: true });
  const orders = page.getByRole('region', { name: 'Command lifecycle' }).getByRole('listitem');
  await expect(board).toBeEnabled();
  await expect(board.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(cross.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(cancel.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Board ferry', exact: true })).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Cross to other landing', exact: true }),
  ).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Cancel transfer', exact: true })).toHaveCount(1);
  await expect(cross).toBeDisabled();
  await expect(cross).toHaveAccessibleDescription('Select the group aboard the ferry.');
  await expect(cancel).toBeDisabled();
  await expect(cancel).toHaveAccessibleDescription('No passenger transfer is active.');
  await cross.press('Enter');
  await cancel.press('Space');
  await expect(orders).toHaveCount(1);
  await board.click();
  await expect(board).toBeDisabled();
  await expect(board).toHaveAccessibleDescription('A ferry order is pending.');
  await board.press('Enter');
  await expect(orders).toHaveCount(2);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await expect(cross).toBeEnabled();
  await cross.press('Enter');
  await expect(cross).toBeDisabled();
  await expect(cross).toHaveAccessibleDescription('A ferry order is pending.');
  await cross.press('Space');
  await expect(status).toHaveText('Passengers aboard. A ferry order is pending.');
  await expect(disembark).toBeDisabled();
  await expect(disembark).toHaveAccessibleDescription('A ferry order is pending.');
  await expect(orders).toHaveCount(3);
  await expect(orders.filter({ hasText: 'Cross on reed-ferry to north-landing' })).toHaveCount(1);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await expect(board).toHaveCount(0);
  await expect(disembark.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Disembark', exact: true })).toHaveCount(1);
  await disembark.click();
  await expect(disembark).toBeDisabled();
  await disembark.press('Enter');
  await expect(orders).toHaveCount(4);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: '4×', exact: true });
  await pause.click();
  await moveFerryCrew(page, -11);
  await moveFerryCrew(page, -8);
  await board.click();
  await play.click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await pause.click();
  await cross.press('Enter');
  await expect(orders.filter({ hasText: 'Cross on reed-ferry to south-landing' })).toHaveCount(1);
  await play.click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await pause.click();
  await disembark.click();
  await play.click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty');
  await pause.click();
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  await expect(position).toContainText('Z 8.00 m');
  await page.locator('canvas').screenshot({ path: test.info().outputPath('ferry-round-trip.png') });
  await page.getByRole('link', { name: 'Restart ferry drill' }).click();
  await expect(page.getByText('Ferry drill · Clear landings')).toBeVisible();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 45_000 });
  expect(errors).toEqual([]);
});

test('keeps passengers aboard until an occupied landing clears', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry&ferry-layout=occupied&renderer=webgl');
  await expect(page.getByText('Ferry drill · Occupied receiving landing')).toBeVisible();
  const status = page.getByRole('status', { name: 'Ferry transfer status' });
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const cross = rail.getByRole('button', { name: 'Cross to other landing', exact: true });
  const cancel = rail.getByRole('button', { name: 'Cancel transfer', exact: true });
  const orders = page.getByRole('region', { name: 'Command lifecycle' });

  const groups = page.getByLabel('Selected group');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const projection = page.locator('[data-camera-z]');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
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
  const guard = await project('reed-landing-guard', 'reed-guard-1');
  const crew = await project('reed-ferry-crew', 'reed-passenger-1');
  await canvas.press('Escape');
  await expect(groups).toHaveValue('');
  await page.mouse.move(Math.min(guard.x, crew.x) - 12, Math.min(guard.y, crew.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(guard.x, crew.x) + 12, Math.max(guard.y, crew.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(cross).toHaveCount(0);
  await expect(cancel).toHaveCount(0);
  await expect(orders.getByRole('listitem')).toHaveCount(0);

  await moveFerryCrew(page, 8);
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await cross.click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await expect(status).toContainText('Passengers remain aboard');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: '4×', exact: true });
  await pause.click();
  await expect(cancel).toBeEnabled();
  await cancel.press('Space');
  await expect(cancel).toHaveAccessibleDescription('A cancel order is pending.');
  const cancelOrder = orders.getByRole('listitem').filter({ hasText: 'Cancel transfer on' });
  await expect(cancelOrder.getByText('accepted', { exact: true })).toHaveCount(1);
  await cancel.press('Enter');
  await expect(cancelOrder).toHaveCount(1);
  await play.click();
  await expect(cancelOrder.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await expect(cancel).toHaveAccessibleDescription('No passenger transfer is active.');

  await pause.click();
  await rail.getByRole('button', { name: 'Disembark', exact: true }).click();
  await play.click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await pause.click();
  await groups.selectOption('reed-landing-guard');
  await page.getByLabel('Destination X').fill('6');
  await page.getByLabel('Destination Z').fill('-11');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test('allows survivors to Disembark while Cross is unavailable @dev-source', async ({ page }) => {
  await page.goto('/');
  const positionMeters = { x: 0, y: 0, z: 3 };
  const groupId = 'reed-ferry-crew';
  const observation: FactionObservation = {
    schemaVersion: 1,
    battleId: 'stale-passenger-manifest',
    rulesetId: 'l02-ferry-v1',
    scenarioId: 'ferry-crossing',
    factionId: 'reed',
    tick: 40,
    tickHz: 30,
    ownEntities: [
      {
        entityId: 'survivor',
        factionId: 'reed',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters,
        facingRadians: 0,
      },
    ],
    ownGroups: [{ groupId, revision: 2, memberIds: ['survivor'], activeOrder: { kind: 'hold' } }],
    enemyContacts: [],
    ferryLandings: [
      {
        landingId: 'south',
        berthPositionMeters: positionMeters,
        facingRadians: 0,
        shoreSlotsMeters: [positionMeters],
      },
      {
        landingId: 'north',
        berthPositionMeters: { ...positionMeters, z: -3 },
        facingRadians: 0,
        shoreSlotsMeters: [{ ...positionMeters, z: -3 }],
      },
    ],
    ferryCorridors: [{ corridorId: 'channel', landingIds: ['south', 'north'] }],
    ferryContacts: [
      {
        vesselId: 'reed-ferry',
        factionId: 'reed',
        profileId: 'shuttle-ferry-v1',
        positionMeters,
        facingRadians: 0,
        speedMetersPerSecond: 0,
        observedTick: 40,
        visibility: 'visible',
        ownState: {
          vesselId: 'reed-ferry',
          factionId: 'reed',
          profileId: 'shuttle-ferry-v1',
          corridorId: 'channel',
          positionMeters,
          facingRadians: 0,
          speedMetersPerSecond: 0,
          phase: 'docked',
          landingId: 'south',
          manifest: {
            groupId,
            groupRevision: 1,
            memberIds: ['survivor', 'casualty'],
            passengerMassKilograms: 150,
            phase: 'aboard',
          },
        },
      },
    ],
  };
  const controls = await page.evaluate(
    async ({ observation, groupId }) => {
      const source = '/src/command/CommandPreview.tsx';
      const { stockFerryControls } = await import(source);
      return stockFerryControls(observation, [groupId], []);
    },
    { observation, groupId },
  );
  expect(controls.action).toMatchObject({ icon: 'disembark-ferry' });
  expect(controls.action.unavailable).toBeUndefined();
  expect(controls.group.revision).toBe(2);
  expect(controls.crossUnavailable).toBe('The passenger roster has changed.');
  expect(controls.transferActions).toMatchObject([
    { icon: 'cross-ferry', unavailable: 'The passenger roster has changed.' },
    { icon: 'cancel-ferry', unavailable: 'No passenger transfer is active.' },
  ]);
});
