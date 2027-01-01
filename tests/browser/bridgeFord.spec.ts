import { expect, test } from './battlefieldTest.js';
import { bridgeMapPoints, clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });

for (const { crossing, label, routeX } of [
  { crossing: 'causeway', label: 'Cross the timber causeway', routeX: -6 },
  { crossing: 'ford', label: 'Wade through the ford', routeX: 6 },
] as const) {
  test(`matches the assembly destination by the ${crossing}`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?mode=command&arena=bridge-and-ford&renderer=webgl');
    await expect(page.getByText('Causeway and Ford', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-crossing-line', timeout);
    await expect
      .poll(async () => {
        const art = page.locator('[data-terrain-water-triangles]');
        return Number(await art.getAttribute('data-terrain-water-triangles'));
      }, timeout)
      .toBeGreaterThan(0);
    const usesDevServer = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .some(({ name }) => new URL(name).pathname === '/@vite/client'),
    );
    if (usesDevServer) {
      await expect
        .poll(
          () =>
            page.evaluate(async () => {
              const source = performance
                .getEntriesByType('resource')
                .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
              if (!source) return null;
              const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
              const meshes = EngineStore.LastCreatedScene?.meshes;
              return (
                meshes?.filter(
                  (mesh) =>
                    [
                      'timber-causeway-planks',
                      'obstacle-bridge-ford-parapet-west',
                      'obstacle-bridge-ford-parapet-east',
                    ].includes(mesh.name) && mesh.isEnabled(),
                ).length ?? null
              );
            }),
          timeout,
        )
        .toBe(3);
    }

    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    if (crossing === 'causeway') {
      await canvas.screenshot({ path: testInfo.outputPath('both-crossings.png') });
    }

    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
    await clickMapPoint(page, bridgeMapPoints[crossing].approach);
    await clickMapPoint(page, bridgeMapPoints[crossing].exit);
    await clickMapPoint(page, bridgeMapPoints.assembly);
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3, timeout);
    // At 4× the line can cross the midstream window between position reads.
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(3, timeout);

    const position = detail(page, 'Group position');
    await expect
      .poll(async () => {
        const coordinates = (await position.textContent())?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
        return (
          Math.abs(Number(coordinates?.[1]) - routeX) < 1 &&
          Math.abs(Number(coordinates?.[2])) < 2.8
        );
      }, timeout)
      .toBe(true);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    if (crossing === 'ford') {
      const current = (await position.textContent())?.match(/Z (-?[\d.]+) m/);
      expect(Math.abs(Number(current?.[1]))).toBeLessThan(3.2);
    }
    await page.getByLabel('Inspect warrior').selectOption('reed-crossing-line-1');
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(page.locator('output[data-entity-id="reed-crossing-line-1"]')).toHaveAttribute(
      'data-warrior-detail',
      'high',
      timeout,
    );
    await canvas.screenshot({ path: testInfo.outputPath(`${crossing}-close.png`) });
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(page.locator('.command-preview__movement-status')).toHaveText('arrived', timeout);
    await expectGroupPosition(page, 0, 11);
    expect(errors).toEqual([]);
  });
}
