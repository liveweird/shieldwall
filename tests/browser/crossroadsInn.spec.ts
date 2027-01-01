import { expect, test, type Page } from './battlefieldTest.js';

const timeout = { timeout: 45_000 };
test.describe.configure({ timeout: 240_000 });

async function renderedSite(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const meshes = EngineStore.LastCreatedScene?.meshes.filter(
      (mesh) => mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0,
    );
    if (!meshes) return null;
    return {
      buildings: meshes.some(({ name }) => name === 'crossroads-inn-buildings'),
      well: meshes.some(({ name }) => name === 'stone-well-crossroads-inn-well'),
      piers: meshes.filter(({ name }) => name.startsWith('obstacle-crossroads-inn-pier-')).length,
    };
  });
}

for (const { label, throughYard } of [
  { label: 'Take the main road', throughYard: false },
  { label: 'Use the stable yard', throughYard: true },
]) {
  test(`issues the Crossroads Inn opening: ${label}`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?mode=command&arena=crossroads-inn&renderer=webgl');
    await expect(page.getByText('Crossroads Inn', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', timeout);
    await expect
      .poll(() => renderedSite(page), timeout)
      .toEqual({ buildings: true, well: true, piers: 4 });

    if (throughYard) {
      const canvas = page.getByLabel('Tactical battlefield', { exact: true });
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('crossroads-inn-overlook.png') });
    }

    await page.getByRole('button', { name: label, exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible(timeout);
    await expect(lifecycle).toContainText(
      throughYard ? 'Move to X 11.4, Z -16' : 'Move to X 0, Z 5.5',
    );
    await expect(page.getByLabel('Destination X')).toHaveValue('0');
    await expect(page.getByLabel('Destination Z')).toHaveValue('5.5');
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible(timeout);
    if (throughYard) {
      const position = page
        .getByText('Group position', { exact: true })
        .locator('..')
        .locator('dd');
      await expect
        .poll(
          async () => {
            const point = (await position.textContent())?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
            if (!point) return false;
            const x = Number(point[1]);
            const z = Number(point[2]);
            return x > 8 && x < 13.6 && z > -13.3 && z < -4.1;
          },
          { timeout: 90_000 },
        )
        .toBe(true);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByLabel('Inspect warrior').selectOption('reed-wall-3');
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await expect(page.locator('output[data-entity-id="reed-wall-3"]')).toHaveAttribute(
        'data-warrior-detail',
        'high',
        timeout,
      );
      await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
        path: testInfo.outputPath('crossroads-inn-yard-close.png'),
      });
    }
    expect(errors).toEqual([]);
  });
}
