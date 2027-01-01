import { expect, test, type Page } from '@playwright/test';
import { completeFerryTransfer } from './ferryActions';

const wait = { timeout: 60_000 };
const url = '/?mode=command&arena=riverbank-port&renderer=webgl';
const play = (page: Page) => page.getByRole('button', { name: '4×', exact: true }).click();
const pause = (page: Page) => page.getByRole('button', { name: 'Pause', exact: true }).click();

test.describe.configure({ timeout: 210_000 });

async function moveGroup(page: Page, x: string, z: string) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  await play(page);
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
    wait,
  );
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  await expect(position).toHaveText(`X ${Number(x).toFixed(2)}, Z ${Number(z).toFixed(2)} m`, wait);
  await pause(page);
}

for (const layout of ['clear', 'occupied']) {
  test(`delivers the crate through Riverbank Port with the ${layout} slot`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
    await page.goto(url);
    const selection = page.getByRole('combobox', { name: 'Receiving cargo slot' });
    if (layout === 'occupied') {
      await selection.selectOption('occupied');
      await expect(page).toHaveURL(/arena=riverbank-port.*ferry-layout=occupied/);
    }
    await expect(selection).toHaveValue(layout);
    await expect(page.locator('[data-arena-art="riverbank-port"]')).toBeVisible(wait);
    const group = page.getByLabel('Selected group');
    const ferry = page.getByRole('status', { name: 'Ferry transfer status' });
    const cargo = page.getByRole('status', { name: 'Ferry cargo status' });
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    await expect(cargo).toHaveAttribute('data-cargo-location', 'shore:south-landing', wait);

    const inspectQuay = () =>
      page.evaluate(async () => {
        const source = performance
          .getEntriesByType('resource')
          .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
        if (!source) return null;
        const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
        const scene = EngineStore.LastCreatedScene;
        if (!scene) return null;
        const aprons = scene.meshes.filter((mesh) => mesh.name === 'timber-causeway-planks');
        return {
          colliders: scene.meshes.filter(
            (mesh) =>
              mesh.name.startsWith('obstacle-port-') && mesh.isPickable && mesh.checkCollisions,
          ).length,
          aprons: aprons.length,
          pickableAprons: aprons.filter((mesh) => mesh.isPickable).length,
        };
      });

    if (layout === 'clear') {
      await expect.poll(inspectQuay, wait).toMatchObject({
        colliders: 2,
        aprons: 2,
        pickableAprons: 0,
      });
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: info.outputPath('riverbank-port-overlook.png') });
    }
    await group.selectOption('reed-ferry-crew');
    await moveGroup(page, '0', '8');
    await completeFerryTransfer(page, 'Board ferry', 'reed-ferry');
    await completeFerryTransfer(page, 'Load cargo', 'reed-ferry');
    await page.getByRole('button', { name: 'Cross to other landing', exact: true }).click();
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(ferry).toHaveText('Crossing to north-landing.', wait);
    await play(page);
    await expect(ferry).toHaveAttribute('data-ferry-phase', 'docked', wait);
    await pause(page);

    await page.getByRole('button', { name: 'Unload cargo', exact: true }).click();
    await play(page);
    if (layout === 'occupied') {
      await expect(cargo).toHaveAttribute('data-transfer-phase', 'awaiting-shore', wait);
      await expect(cargo).toHaveAttribute('data-cargo-location', 'aboard:reed-ferry');
      await pause(page);
      await group.selectOption('reed-landing-guard');
      await moveGroup(page, '6', '-11');
      await group.selectOption('reed-ferry-crew');
      await play(page);
    }
    await expect(cargo).toHaveAttribute('data-cargo-location', 'shore:north-landing', wait);
    await pause(page);
    await page.getByRole('button', { name: 'Disembark', exact: true }).click();
    await play(page);
    await expect(ferry).toHaveAttribute('data-transfer-phase', 'empty', wait);
    await pause(page);
    await moveGroup(page, '-3.75', '-9.5');
    await moveGroup(page, '-3.5', '-10.5');
    await expect(cargo).toHaveAttribute('data-cargo-location', 'shore:north-landing');
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await canvas.screenshot({ path: info.outputPath(`riverbank-port-${layout}-north-quay.png`) });
    await page.getByRole('link', { name: 'Restart Riverbank Port', exact: true }).click();
    await expect(selection).toHaveValue(layout);
    await expect(cargo).toHaveAttribute('data-cargo-location', 'shore:south-landing', wait);
    expect(errors).toEqual([]);
  });
}
