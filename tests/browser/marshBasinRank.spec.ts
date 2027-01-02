import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';
import { clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

const ready = { timeout: 55_000 };
const routes = {
  firm: [
    [-5, -7.5],
    [-7, 0],
    [-5, 7.5],
    [0, 11],
  ],
  mud: [
    [5, -7.5],
    [5, 7.5],
    [0, 11],
  ],
} as const;

for (const path of ['firm', 'mud'] as const) {
  test(`takes six warriors across Marsh Basin by the ${path} route with an ordinary planned Move`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=marsh-basin-rank&renderer=webgl');
    await expect(page.getByText('Marsh Basin rank', { exact: true })).toBeVisible(ready);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-marsh-line', ready);
    await expect(page.locator('[data-arena-art="marsh"]')).toBeVisible(ready);
    const inspect = page.getByLabel('Inspect warrior');
    await inspect.selectOption('reed-marsh-line-1');
    await expect(detail(page, 'Preferred formation')).toContainText('3 files');
    await expectGroupPosition(page, 0, -11);
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    const waypointPlan = page.getByRole('button', { name: 'Plan waypoints', exact: true });
    const draft = page.getByRole('list', { name: 'Planned waypoints' });
    const x = page.getByLabel('Destination X');
    const z = page.getByLabel('Destination Z');

    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    await page.getByText('Marsh route coordinates', { exact: true }).click();
    await expect(
      page.getByText(path === 'firm' ? 'Firm ridge' : 'Mud channel', { exact: true }),
    ).toBeVisible();
    await waypointPlan.click();
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    await canvas.screenshot({ path: test.info().outputPath(`marsh-${path}-overlook.png`) });
    await clickMapPoint(page, path === 'firm' ? [0.58127, 0.64868] : [0.41873, 0.64868]);
    await expect(draft.getByRole('listitem')).toHaveCount(1, ready);
    expect(Math.abs(Number(await x.inputValue()) - routes[path][0][0])).toBeLessThan(0.35);
    expect(Math.abs(Number(await z.inputValue()) - routes[path][0][1])).toBeLessThan(0.35);
    await page.getByRole('button', { name: 'Undo waypoint', exact: true }).click();

    for (const [stopX, stopZ] of routes[path]) {
      await x.fill(String(stopX));
      await z.fill(String(stopZ));
      await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
    }
    await expect(draft.getByRole('listitem')).toHaveCount(routes[path].length);
    await page.getByRole('button', { name: 'Issue route', exact: true }).click();
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
    await expect(lifecycle.getByText(/Queue waypoint/u)).toHaveCount(0);

    await advanceBattleToTick(page, path === 'firm' ? 267 : 350, '4×');
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
    const depths: number[] = [];
    for (let member = 1; member <= 6; member += 1) {
      await inspect.selectOption(`reed-marsh-line-${member}`);
      depths.push(Number.parseFloat((await detail(page, 'Water depth').textContent()) ?? ''));
    }
    if (path === 'firm') expect(depths).toEqual([0, 0, 0, 0, 0, 0]);
    else
      for (const depth of depths) {
        expect(depth).toBeGreaterThan(0.2);
        expect(depth).toBeLessThanOrEqual(0.32);
      }
    await canvas.screenshot({ path: test.info().outputPath(`marsh-${path}-midpoint.png`) });
    const arrival = path === 'firm' ? 540 : 721;
    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving');
    await advanceBattleToTick(page, arrival, '4×');
    await expect(detail(page, 'Movement')).toHaveText('arrived');
    await expectGroupPosition(page, 0, 11);
    await expect(detail(page, 'Preferred formation')).toContainText('3 files');
    expect(errors).toEqual([]);
  });
}
