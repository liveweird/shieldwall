import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';
import { detail } from './bridgeMap.js';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

const yardStops = [
  [-6.3, -8],
  [-6.3, -1],
  [-10.7, -1],
  [-10.7, 4.7],
  [0, 7],
] as const;

for (const route of ['lane', 'yard'] as const) {
  test(`reaches the Abandoned Village green by the ${route} route`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=abandoned-village&renderer=webgl');
    await expect(page.getByText('Abandoned Village', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-village-line', timeout);
    await expect(page.locator('[data-arena-art="abandoned-village"]')).toBeVisible(timeout);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    const x = page.getByLabel('Destination X');
    const z = page.getByLabel('Destination Z');
    const facing = page.getByLabel('Arrival heading (degrees)', { exact: true });
    await page.getByText('Village route coordinates', { exact: true }).click();
    if (route === 'lane') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('abandoned-village-overlook.png') });
      await x.fill('0');
      await z.fill('7');
      await facing.fill('0');
      await page.getByRole('button', { name: 'Issue move', exact: true }).click();
    } else {
      await expect(page.getByRole('list', { name: 'Ruined yard waypoints' })).toBeVisible();
      await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
      await facing.fill('0');
      for (const [stopX, stopZ] of yardStops) {
        await x.fill(String(stopX));
        await z.fill(String(stopZ));
        await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
      }
      const waypoints = page.getByRole('list', { name: 'Planned waypoints' });
      await expect(waypoints.getByText(/Face 0°/u)).toHaveCount(yardStops.length);
      await facing.fill('');
      await facing.press('Minus');
      expect(await facing.evaluate((field: HTMLInputElement) => field.validity.badInput)).toBe(
        true,
      );
      await page.getByRole('button', { name: 'Issue route', exact: true }).click();
    }

    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, timeout);
    const position = detail(page, 'Group position');
    if (route === 'yard') {
      await advanceBattleToTick(page, 305, '4×');
      await expect(position).toHaveText(/X -6\.[\d]+, Z -[123]\.[\d]+ m/u, timeout);
      await page.getByLabel('Inspect warrior').selectOption('reed-village-line-1');
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('abandoned-village-yard.png') });
    }
    const arrival = route === 'lane' ? 372 : 744;
    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving', timeout);
    await advanceBattleToTick(page, arrival, '4×');
    await expect(position).toHaveText('X 0.00, Z 7.00 m', timeout);
    await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test(
  'renders the nine pickable Abandoned Village obstacles in development',
  { tag: '@dev-scene' },
  async ({ page }) => {
    await page.goto('/?mode=command&arena=abandoned-village&renderer=webgl');
    await expect(page.locator('[data-arena-art="abandoned-village"]')).toBeVisible(timeout);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const source = performance
              .getEntriesByType('resource')
              .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
            if (!source) return null;
            const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
            return (
              EngineStore.LastCreatedScene?.meshes.filter(
                (mesh) =>
                  mesh.name.startsWith('obstacle-abandoned-village-') &&
                  mesh.isPickable &&
                  mesh.isEnabled(),
              ).length ?? null
            );
          }),
        timeout,
      )
      .toBe(9);
  },
);
