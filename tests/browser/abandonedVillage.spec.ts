import { expect, test } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

for (const { route, label } of [
  { route: 'lane', label: 'Advance along the village lane' },
  { route: 'yard', label: 'Slip through the ruined yard' },
]) {
  test(`reaches the Abandoned Village green by the ${route} route`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
    await page.goto('/?mode=command&arena=abandoned-village&renderer=webgl');
    await expect(page.getByText('Abandoned Village', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-village-line', timeout);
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

    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (route === 'lane') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('abandoned-village-overlook.png') });
    }

    await page.getByRole('button', { name: label, exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible(timeout);
    await page.getByRole('button', { name: route === 'yard' ? '1×' : '4×', exact: true }).click();
    const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
    if (route === 'yard') {
      await expect
        .poll(async () => {
          const coordinates = (await position.textContent())?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
          if (!coordinates) return false;
          const x = Number(coordinates[1]);
          const z = Number(coordinates[2]);
          return x > -8.7 && x < -5.2 && z > -3.8 && z < -1;
        }, timeout)
        .toBe(true);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByLabel('Inspect warrior').selectOption('reed-village-line-1');
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('abandoned-village-yard.png') });
      await page.getByRole('button', { name: '4×', exact: true }).click();
    }
    await expect(position).toHaveText('X 0.00, Z 7.00 m', timeout);
    await expect(page.locator('.command-preview__movement-status')).toHaveText('arrived', timeout);
    expect(errors).toEqual([]);
  });
}
