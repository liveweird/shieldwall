import { expect, test, type Page } from './battlefieldTest.js';

const timeout = { timeout: 45_000 };
test.describe.configure({ timeout: 240_000 });

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function renderedYard(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const meshes =
      EngineStore.LastCreatedScene?.meshes.filter(
        (mesh) => mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0,
      ) ?? [];
    return {
      well: meshes.some(({ name }) => name === 'stone-well-hamlet-yard-well'),
      fences: meshes.some(({ name }) => name.startsWith('obstacle-hamlet-yard-fence-')),
      gatePosts: meshes.filter(({ name }) => name.startsWith('obstacle-hamlet-yard-gate-')).length,
    };
  });
}

for (const { label, x, throughGate } of [
  { label: 'Open approach', x: -5, throughGate: false },
  { label: 'Fenced yard', x: 5.5, throughGate: true },
]) {
  const z = -12.5;
  test(`orders Reed wall in Hamlet Yard: ${label}`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/?mode=command&arena=hamlet-yard&renderer=webgl');
    await expect(page.getByText('Hamlet Yard', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', timeout);
    await expect(page.getByRole('link', { name: 'Restart Hamlet Yard' })).toHaveAttribute(
      'href',
      /arena=hamlet-yard.*renderer=webgl/,
    );
    await expect(page.locator('[data-arena-art="cliff-hamlet"]')).toBeVisible(timeout);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (throughGate) {
      await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await expect(page.locator('output[data-entity-id="reed-wall-1"]')).toHaveAttribute(
        'data-warrior-detail',
        'low',
      );
      await canvas.screenshot({ path: testInfo.outputPath('hamlet-yard-overlook.png') });
    }

    await expect(page.getByRole('region', { name: 'Hamlet Yard routes' })).toContainText(
      `${label} · X ${x.toFixed(2)}, Z ${z.toFixed(2)} m`,
    );
    await page.getByLabel('Destination X').fill(String(x));
    await page.getByLabel('Destination Z').fill(String(z));
    await page.getByRole('button', { name: 'Issue move', exact: true }).click();
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle).toContainText(`Move to X ${x}, Z ${z}`);
    await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
    await expect(metric(page, 'Battle tick')).toHaveText('0');

    const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible(timeout);
    await expect(movement).toHaveText('arrived', { timeout: 90_000 });
    await expect(
      page.getByText('Group position', { exact: true }).locator('..').locator('dd'),
    ).toHaveText(`X ${x.toFixed(2)}, Z ${z.toFixed(2)} m`);

    if (throughGate) {
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
      await expect(page.locator('output[data-entity-id="reed-wall-1"]')).toHaveAttribute(
        'data-warrior-detail',
        'high',
        timeout,
      );
      await canvas.screenshot({ path: testInfo.outputPath('hamlet-yard-close.png') });
    }
    expect(errors).toEqual([]);
  });
}

test(
  'renders the Hamlet Yard well, fences and gateposts',
  { tag: '@dev-scene' },
  async ({ page }) => {
    await page.goto('/?mode=command&arena=hamlet-yard&renderer=webgl');
    await expect(page.locator('[data-arena-art="cliff-hamlet"]')).toBeVisible(timeout);
    await expect
      .poll(() => renderedYard(page), timeout)
      .toEqual({
        well: true,
        fences: true,
        gatePosts: 2,
      });
  },
);
