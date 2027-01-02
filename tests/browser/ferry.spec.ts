import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { expect, test } from '@playwright/test';

async function stageAtSourceLanding(page: import('@playwright/test').Page) {
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('8');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('boards, crosses and disembarks the whole infantry group', async ({ page }) => {
  test.setTimeout(150_000);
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
  await stageAtSourceLanding(page);

  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  const board = rail.getByRole('button', { name: 'Board ferry', exact: true });
  const disembark = rail.getByRole('button', { name: 'Disembark', exact: true });
  const cross = page.getByRole('button', { name: 'Cross to other landing', exact: true });
  const orders = page.getByRole('region', { name: 'Command lifecycle' }).getByRole('listitem');
  await expect(board).toBeEnabled();
  await expect(board.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Board ferry', exact: true })).toHaveCount(1);
  await board.click();
  await expect(board).toBeDisabled();
  await expect(board).toHaveAccessibleDescription('A ferry order is pending.');
  await board.press('Enter');
  await expect(orders).toHaveCount(2);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await cross.click();
  await expect(cross).toBeDisabled();
  await expect(cross).toHaveAccessibleDescription('A ferry order is pending.');
  await expect(status).toHaveText('Passengers aboard. A ferry order is pending.');
  await expect(disembark).toBeDisabled();
  await expect(disembark).toHaveAccessibleDescription('A ferry order is pending.');
  await expect(orders).toHaveCount(3);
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
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('-11');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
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
  await stageAtSourceLanding(page);
  await page.getByRole('button', { name: 'Board ferry' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'aboard');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(status).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await expect(status).toContainText('Passengers remain aboard');
  await expect(page.getByRole('button', { name: 'Cancel transfer' })).toBeEnabled();

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Selected group').selectOption('reed-landing-guard');
  await page.getByLabel('Destination X').fill('6');
  await page.getByLabel('Destination Z').fill('-11');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(status).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test('offers Disembark to survivors using the new group revision without enabling Cross', async ({
  page,
}) => {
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
});
