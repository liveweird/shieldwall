import { expect, test } from '@playwright/test';

const timeout = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
});

for (const { crossing, label, firstX } of [
  { crossing: 'causeway', label: 'Cross the timber causeway', firstX: -6 },
  { crossing: 'ford', label: 'Wade through the ford', firstX: 6 },
]) {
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

    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (crossing === 'causeway') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('both-crossings.png') });
    }

    await page.getByRole('button', { name: label, exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible(timeout);
    await expect(lifecycle).toContainText(`Move to X ${firstX}, Z -6`);
    await expect(page.getByLabel('Destination X')).toHaveValue('0');
    await expect(page.getByLabel('Destination Z')).toHaveValue('11');
    await page
      .getByRole('button', { name: crossing === 'ford' ? '1×' : '4×', exact: true })
      .click();
    await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible(timeout);

    const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
    await expect
      .poll(async () => {
        const z = (await position.textContent())?.match(/Z (-?[\d.]+) m/);
        return z ? Math.abs(Number(z[1])) < 2.8 : false;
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
    await expect(position).toHaveText('X 0.00, Z 11.00 m', timeout);
    expect(errors).toEqual([]);
  });
}
