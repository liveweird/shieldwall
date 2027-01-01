import { expect, test, type Page } from '@playwright/test';

const timeout = { timeout: 45_000 };
test.describe.configure({ timeout: 240_000 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
});

function battleTick(page: Page) {
  return page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
}

async function renderedWounds(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const meshes = EngineStore.LastCreatedScene?.meshes;
    if (!meshes) return null;
    return meshes
      .filter(
        (mesh) =>
          mesh.name.startsWith('wound-mark-') &&
          mesh.isEnabled() &&
          mesh.isVisible &&
          mesh.visibility > 0,
      )
      .map(({ name }) => name)
      .sort();
  });
}

test('preserves the owned arm wound through paused detail changes and clears it on a clean restart', async ({
  page,
}, testInfo) => {
  await page.goto('/?mode=command&arena=ridge-fence&line=wounded&renderer=webgl');
  await expect(page.getByText(/Ridge and Fence · Wounded line/)).toBeVisible(timeout);
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-2', timeout);
  const projection = page.locator('output[data-entity-id="reed-wall-2"]');
  const wound = ['wound-mark-reed-wall-2-left-arm'];
  await expect.poll(() => renderedWounds(page), timeout).toEqual(wound);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low', timeout);
  await expect.poll(() => renderedWounds(page), timeout).toEqual(wound);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await page.getByLabel('Warrior angle').selectOption('shield');
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', timeout);
  await expect.poll(() => renderedWounds(page), timeout).toEqual(wound);
  await expect(battleTick(page)).toHaveText('0');
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: testInfo.outputPath('wounded-left-arm.png'),
  });

  await page.getByLabel('Reed line').selectOption('intact');
  await expect(page.getByText(/Ridge and Fence · Intact line/)).toBeVisible(timeout);
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-2', timeout);
  await expect(projection).toHaveAttribute('data-warrior-detail', /high|low/, timeout);
  await expect.poll(() => renderedWounds(page), timeout).toEqual([]);
  await expect(battleTick(page)).toHaveText('0');
});

test('shows a fresh right-arm cut after the observed grip failure', async ({ page }) => {
  await page.goto('/?mode=command&arena=weapon-loss&weapon-layout=grip&renderer=webgl');
  await page.getByLabel('Inspect warrior').selectOption('reed-stance-defender-1', timeout);
  await expect.poll(() => renderedWounds(page), timeout).toEqual([]);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(() => renderedWounds(page), timeout)
    .toContain('wound-mark-reed-stance-defender-1-right-arm');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect
    .poll(() => renderedWounds(page), timeout)
    .toContain('wound-mark-reed-stance-defender-1-right-arm');
});
