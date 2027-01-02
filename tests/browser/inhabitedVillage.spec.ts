import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test } from './battlefieldTest.js';
import { detail } from './bridgeMap.js';

const ready = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

const westStops = [
  [-21, -20],
  [-21, -4],
  [0, -4],
  [0, 2],
] as const;

for (const route of ['south', 'west'] as const) {
  test(`takes all six Reed warriors into Inhabited Village through the ${route} gate`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installBattleClockCheckpoint(page);
    await page.goto('/?mode=command&arena=inhabited-village&renderer=webgl');
    await expect(page.getByText('Inhabited Village', { exact: true })).toBeVisible(ready);
    const group = page.getByLabel('Selected group');
    await group.selectOption('reed-wall');
    const visual = page.locator('[data-arena-art="inhabited-village"]');
    await expect(visual).toBeVisible(ready);
    const control = (name: string) => page.getByRole('button', { name, exact: true });
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    const x = page.getByLabel('Destination X');
    const z = page.getByLabel('Destination Z');
    const heading = page.getByLabel('Arrival heading (degrees)', { exact: true });
    await page.getByText('Inhabited Village route coordinates', { exact: true }).click();
    if (route === 'south') {
      await control('Overlook').click();
      await canvas.screenshot({ path: info.outputPath('inhabited-village-overlook.png') });
      await x.fill('0');
      await z.fill('2');
      await heading.fill('0');
      await control('Issue move').click();
    } else {
      await control('Plan waypoints').click();
      await heading.fill('0');
      for (const [stopX, stopZ] of westStops) {
        await x.fill(String(stopX));
        await z.fill(String(stopZ));
        await control('Add waypoint').click();
      }
      const waypoints = page.getByRole('list', { name: 'Planned waypoints' });
      await expect(waypoints.getByText(/Face 0°/u)).toHaveCount(westStops.length);
      await control('Issue route').click();
    }
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
    const position = detail(page, 'Group position');
    const gate = route === 'south' ? { x: 0, z: -13.7 } : { x: -17.7, z: -4 };
    await position.evaluate((node, goal) => {
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!pause) throw new Error('Missing pause control');
      const monitor = new MutationObserver(() => {
        const coords = node.textContent?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
        if (!coords || Math.hypot(Number(coords[1]) - goal.x, Number(coords[2]) - goal.z) >= 0.85)
          return;
        pause.click();
        monitor.disconnect();
      });
      monitor.observe(node, { childList: true, characterData: true, subtree: true });
    }, gate);
    await control('4×').click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, ready);
    await expect(control('Pause')).toHaveAttribute('aria-pressed', 'true', ready);
    const crossing = (await position.textContent())!.match(/X (-?[\d.]+), Z (-?[\d.]+) m/)!;
    expect(Math.hypot(Number(crossing[1]) - gate.x, Number(crossing[2]) - gate.z)).toBeLessThan(
      1.35,
    );
    await control(route === 'west' ? 'Overlook' : 'Close inspection').click();
    await canvas.screenshot({ path: info.outputPath(`inhabited-village-${route}-gate.png`) });
    const arrival = route === 'south' ? 433 : 1312;
    await advanceBattleToTick(page, arrival - 1, '4×');
    await expect(detail(page, 'Movement')).toHaveText('moving', ready);
    await advanceBattleToTick(page, arrival, '4×');
    await expect(position).toHaveText('X 0.00, Z 2.00 m', ready);
    await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
    await expect(detail(page, 'Members')).toHaveText('6');
    await expect(detail(page, 'Preferred formation')).toContainText('6 files');
    await expect(detail(page, 'Preferred formation')).toContainText('facing 0°');
    await page.getByRole('link', { name: 'Restart Inhabited Village', exact: true }).click();
    await expect(group).toHaveValue('reed-wall', ready);
    await expect(position).toHaveText('X 0.00, Z -20.00 m', ready);
    expect(errors).toEqual([]);
  });
}

test(
  'renders the Inhabited Village gates, building batch and wells in development',
  { tag: '@dev-scene' },
  async ({ page }) => {
    await page.goto('/?mode=command&arena=inhabited-village&renderer=webgl');
    await expect(page.locator('[data-arena-art="inhabited-village"]')).toBeVisible(ready);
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
            return {
              pickable: meshes.filter(
                (mesh) =>
                  mesh.name.startsWith('obstacle-inhabited-village-') &&
                  mesh.isPickable &&
                  mesh.checkCollisions,
              ).length,
              buildings: meshes.filter(({ name }) => name === 'inhabited-village-buildings').length,
              wells: meshes.filter(({ name }) => name.startsWith('stone-well-inhabited-village-'))
                .length,
            };
          }),
        ready,
      )
      .toEqual({ pickable: 20, buildings: 1, wells: 2 });
  },
);
