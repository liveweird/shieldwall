import { expect, test, type Page } from '@playwright/test';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';

const ready = { timeout: 60_000 };

test.describe.configure({ timeout: 150_000 });
test.use({ viewport: { width: 1366, height: 768 } });

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

const routes = {
  switchback: {
    side: -1,
    stops: [
      [0, -9],
      [-13, -5],
      [-5, 0],
      [-14, 5],
      [-9, 9],
      [0, 10],
    ],
    arrival: 1453,
  },
  screened: {
    side: 1,
    stops: [
      [0, -9],
      [8, -5],
      [8, 4],
      [6, 8],
      [0, 10],
    ],
    arrival: 1087,
  },
} as const;

for (const route of ['switchback', 'screened'] as const) {
  test(`takes the same six-file line to the hilltop via the ${route} route`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=cliff-hamlet-hillside&renderer=webgl');
    await expect(page.getByText('Cliff Hamlet Hillside', { exact: true })).toBeVisible(ready);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', ready);
    await expect(page.locator('[data-arena-art="cliff-hamlet-hillside"]')).toBeVisible(ready);
    await expect(detail(page, 'Preferred formation')).toContainText('6 files');

    const control = (name: string) => page.getByRole('button', { name, exact: true });
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (route === 'switchback') {
      await control('Overlook').click();
      await canvas.screenshot({ path: info.outputPath('hamlet-hillside-opening.png') });
    }
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    const { stops, side, arrival } = routes[route];
    await page.getByText('Hillside route coordinates', { exact: true }).click();
    await control('Plan waypoints').click();
    const x = page.getByLabel('Destination X');
    const z = page.getByLabel('Destination Z');
    const heading = page.getByLabel('Arrival heading (degrees)', { exact: true });
    await expect(heading).toHaveValue('');
    for (const [index, [stopX, stopZ]] of stops.entries()) {
      await x.fill(String(stopX));
      await z.fill(String(stopZ));
      if (index === stops.length - 1) await heading.fill('0');
      await control('Add waypoint').click();
    }
    const waypoints = page.getByRole('list', { name: 'Planned waypoints' }).getByRole('listitem');
    await expect(waypoints).toHaveCount(stops.length);
    await expect(waypoints.filter({ hasText: /Face/u })).toHaveCount(1);
    await expect(waypoints.last()).toHaveText('X 0, Z 10 · Face 0°');
    await control('Issue route').click();
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
    await control('4×').click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, ready);
    const position = detail(page, 'Group position');
    await expect
      .poll(async () => {
        const coords = (await position.textContent())?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
        if (!coords) return false;
        return side * Number(coords[1]) > 2 && Math.abs(Number(coords[2])) < 4;
      }, ready)
      .toBe(true);
    await control('Pause').click();
    await expect(control('Pause')).toHaveAttribute('aria-pressed', 'true');

    await control('Overlook').click();
    await canvas.screenshot({ path: info.outputPath(`hamlet-hillside-${route}-overlook.png`) });
    await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
    await control('Close inspection').click();
    await canvas.screenshot({ path: info.outputPath(`hamlet-hillside-${route}-close.png`) });

    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving', ready);
    await advanceBattleToTick(page, arrival, '4×');
    await expect(position).toContainText('X 0.00, Z 10.00 m', ready);
    await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
    await expect(detail(page, 'Members')).toHaveText('6');
    await expect(detail(page, 'Preferred formation')).toContainText('6 files');
    await expect(detail(page, 'Preferred formation')).toContainText('facing 0°');
    expect(errors).toEqual([]);
  });
}
