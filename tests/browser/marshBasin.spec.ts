import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';
import { detail, expectGroupPosition } from './bridgeMap.js';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

const routes = [
  {
    name: 'firm',
    guide: 'Firm ridge',
    midpoint: 280,
    midpointX: -7,
    arrival: 568,
    stops: [
      [-5, -7.5],
      [-7, 0],
      [-5, 7.5],
      [0, 11],
    ],
  },
  {
    name: 'mud',
    guide: 'Mud channel',
    midpoint: 348,
    midpointX: 5,
    arrival: 717,
    stops: [
      [5, -7.5],
      [5, 7.5],
      [0, 11],
    ],
  },
] as const;

for (const { name, guide, midpoint, midpointX, arrival, stops } of routes) {
  test(`crosses Marsh Basin by the ${name} route with an ordinary planned Move`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=marsh-basin&renderer=webgl');
    await expect(page.getByText('Marsh Basin', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-marsh-line', timeout);
    const visual = page.locator('[data-arena-art="marsh"]');
    await expect(visual).toBeVisible(timeout);
    await expect
      .poll(async () => Number(await visual.getAttribute('data-terrain-water-triangles')))
      .toBeGreaterThan(0);
    await expect
      .poll(async () => Number(await visual.getAttribute('data-terrain-vegetation-meshes')))
      .toBeGreaterThan(0);
    await page.getByLabel('Inspect warrior').selectOption('reed-marsh-line-1');
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });

    if (name === 'firm') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('marsh-basin-overlook.png') });
    }

    await page.getByText('Marsh route coordinates', { exact: true }).click();
    await expect(page.getByText(guide, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
    await page.getByLabel('Arrival heading (degrees)', { exact: true }).fill('0');
    for (const [x, z] of stops) {
      await page.getByLabel('Destination X').fill(String(x));
      await page.getByLabel('Destination Z').fill(String(z));
      await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
    }
    const planned = page.getByRole('list', { name: 'Planned waypoints' });
    await expect(planned.getByRole('listitem')).toHaveText(
      stops.map(([x, z]) => `X ${x}, Z ${z} · Face 0°`),
    );
    await page.getByRole('button', { name: 'Issue route', exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, timeout);
    await advanceBattleToTick(page, midpoint, '4×');
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, timeout);
    await expectGroupPosition(page, midpointX, 0);
    if (name === 'firm') {
      await expect(detail(page, 'Water depth')).toHaveText('0.00 m', timeout);
    } else {
      await expect(detail(page, 'Water depth')).toHaveText('0.32 m', timeout);
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('marsh-basin-wading.png') });
    }
    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving', timeout);
    await advanceBattleToTick(page, arrival, '4×');
    await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 11.00 m', timeout);
    await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
    expect(errors).toEqual([]);
  });
}
