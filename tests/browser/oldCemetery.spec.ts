import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';
import { detail, expectGroupPosition } from './bridgeMap.js';

const ready = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

const routes = [
  { name: 'chapel', guide: 'Chapel path', pathX: -6.5, midpoint: 382, arrival: 631, visible: '0' },
  { name: 'graves', guide: 'Grave aisle', pathX: 4.3, midpoint: 337, arrival: 541, visible: '1' },
] as const;

for (const { name, guide, pathX, midpoint, arrival, visible } of routes) {
  test(`marches the same Old Cemetery line via ${name} with an ordinary planned Move`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=old-cemetery&renderer=webgl');
    await expect(page.getByText('Old Cemetery', { exact: true })).toBeVisible(ready);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-churchyard-line', ready);
    await expect(page.locator('[data-arena-art="old-cemetery"]')).toBeVisible(ready);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (name === 'chapel') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: info.outputPath('old-cemetery-overlook.png') });
    }

    await page.getByText('Cemetery route coordinates', { exact: true }).click();
    await expect(page.getByText(guide, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
    await page.getByLabel('Arrival heading (degrees)', { exact: true }).fill('0');
    const stops = [
      [0, -5],
      [pathX, -5],
      [pathX, 5],
      [0, 5],
    ];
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
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
    await advanceBattleToTick(page, midpoint, '4×');
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, ready);
    await expectGroupPosition(page, pathX, 0);
    const visibleEnemies = page
      .getByText('Visible enemies', { exact: true })
      .locator('..')
      .locator('strong');
    await expect(visibleEnemies).toHaveText(visible);
    await page.getByLabel('Inspect warrior').selectOption('reed-churchyard-line-1');
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await canvas.screenshot({ path: info.outputPath(`old-cemetery-${name}.png`) });
    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving', ready);
    await advanceBattleToTick(page, arrival, '4×');
    await expect(detail(page, 'Group position')).toHaveText('X 0.00, Z 5.00 m', ready);
    await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
    expect(errors).toEqual([]);
  });
}

test(
  'renders the Old Cemetery chapel, piers and eight graves in development',
  { tag: '@dev-scene' },
  async ({ page }) => {
    await page.goto('/?mode=command&arena=old-cemetery&renderer=webgl');
    await expect(page.locator('[data-arena-art="old-cemetery"]')).toBeVisible(ready);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const source = performance
              .getEntriesByType('resource')
              .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
            if (!source) return null;
            const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
            const meshes = EngineStore.LastCreatedScene?.meshes ?? [];
            const colliders = meshes.filter(
              (mesh) =>
                mesh.name.startsWith('obstacle-old-cemetery-') &&
                mesh.isPickable &&
                mesh.checkCollisions,
            );
            return {
              chapel: colliders.some(({ name }) => name === 'obstacle-old-cemetery-chapel'),
              graves: colliders.filter(({ name }) =>
                name.startsWith('obstacle-old-cemetery-grave-'),
              ).length,
              piers: colliders.filter(({ name }) => name.startsWith('obstacle-old-cemetery-pier-'))
                .length,
              dressedBatches: meshes.filter(({ name }) => name === 'old-cemetery-stonework').length,
            };
          }),
        ready,
      )
      .toEqual({ chapel: true, graves: 8, piers: 2, dressedBatches: 1 });
  },
);
