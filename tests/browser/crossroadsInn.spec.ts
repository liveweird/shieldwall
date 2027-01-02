import { expect, test, type Page } from './battlefieldTest.js';
import { detail } from './bridgeMap.js';

const timeout = { timeout: 45_000 };
test.describe.configure({ timeout: 240_000 });

const arena = '/?mode=command&arena=crossroads-inn&renderer=webgl';
const stableYardStops = [
  [11.4, -16],
  [11.4, -10],
  [11.8, 4.1],
  [0, 5.5],
] as const;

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

test('renders the Crossroads Inn buildings, well and four gateway piers in development', async ({
  page,
}) => {
  await page.goto(arena);
  await expect
    .poll(() => renderedSite(page), timeout)
    .toEqual({ buildings: true, well: true, piers: 4 });
});

async function groupPosition(page: Page): Promise<{ x: number; z: number }> {
  const point = (await detail(page, 'Group position').textContent())?.match(
    /X (-?[\d.]+), Z (-?[\d.]+) m/,
  );
  return { x: Number(point?.[1]), z: Number(point?.[2]) };
}

for (const approach of ['main road', 'stable yard'] as const) {
  test(`moves the Crossroads Inn rank along the ${approach} with ordinary controls`, async ({
    page,
  }, testInfo) => {
    const throughYard = approach === 'stable yard';
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(arena);
    await expect(page.getByText('Crossroads Inn', { exact: true })).toBeVisible(timeout);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', timeout);
    await expect(page.getByRole('button', { name: 'Take the main road' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Use the stable yard' })).toHaveCount(0);
    await page.getByText('Crossroads Inn route coordinates', { exact: true }).click();
    await expect(
      page.getByText(throughYard ? 'Stable yard' : 'Main road', { exact: true }),
    ).toBeVisible();

    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    const x = page.getByLabel('Destination X');
    const z = page.getByLabel('Destination Z');
    const speed = page.getByRole('button', { name: '4×', exact: true });

    if (throughYard) {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: testInfo.outputPath('crossroads-inn-overlook.png') });
      await page.getByRole('button', { name: 'Plan waypoints', exact: true }).click();
      for (const [stopX, stopZ] of stableYardStops) {
        await x.fill(String(stopX));
        await z.fill(String(stopZ));
        await page.getByRole('button', { name: 'Add waypoint', exact: true }).click();
      }
      await expect(
        page.getByRole('list', { name: 'Planned waypoints' }).getByRole('listitem'),
      ).toHaveText(stableYardStops.map(([stopX, stopZ]) => `X ${stopX}, Z ${stopZ}`));
      await page.getByRole('button', { name: 'Issue route', exact: true }).click();
    } else {
      await x.fill('0');
      await z.fill('5.5');
      await page.getByRole('button', { name: 'Issue move', exact: true }).click();
    }

    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, timeout);
    await expect(lifecycle).toContainText(
      throughYard ? 'Move to X 11.4, Z -16 · 3 waypoints queued' : 'Move to X 0, Z 5.5',
    );
    await expect(lifecycle.getByText(/Queue waypoint/u)).toHaveCount(0);
    await expect(x).toHaveValue('0');
    await expect(z).toHaveValue('5.5');
    await speed.click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, timeout);
    if (throughYard) {
      await expect
        .poll(
          async () => {
            const { x, z } = await groupPosition(page);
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
      await canvas.screenshot({
        path: testInfo.outputPath('crossroads-inn-yard-close.png'),
      });
      await speed.click();
      await expect
        .poll(
          async () => {
            const { x, z } = await groupPosition(page);
            return x > 10.5 && x < 14 && z > -3.5;
          },
          { timeout: 90_000 },
        )
        .toBe(true);
    } else {
      await expect
        .poll(async () => {
          const { x, z } = await groupPosition(page);
          return Math.abs(x) < 3.4 && z > -12;
        }, timeout)
        .toBe(true);
    }
    expect(errors).toEqual([]);
  });
}
