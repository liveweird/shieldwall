import { expect, test } from '@playwright/test';
import { trackWarriorMeshResources } from './warriorMeshes';

const ready = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

for (const { route, label } of [
  { route: 'south', label: 'Enter through the south gate' },
  { route: 'west', label: 'Take the west chapel lane' },
]) {
  test(`takes all six Reed warriors into Inhabited Village through the ${route} gate`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await trackWarriorMeshResources(page);
    await page.goto('/?mode=command&arena=inhabited-village&renderer=webgl');
    await expect(page.getByText('Inhabited Village', { exact: true })).toBeVisible(ready);
    const group = page.getByLabel('Selected group');
    await group.selectOption('reed-wall');
    const visual = page.locator('[data-arena-art="inhabited-village"]');
    await expect(visual).toBeVisible(ready);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (route === 'south') {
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
                buildings: meshes.filter(({ name }) => name === 'inhabited-village-buildings')
                  .length,
                wells: meshes.filter(({ name }) => name.startsWith('stone-well-inhabited-village-'))
                  .length,
              };
            }),
          ready,
        )
        .toEqual({ pickable: 20, buildings: 1, wells: 2 });
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: info.outputPath('inhabited-village-overlook.png') });
    }
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'Command lifecycle' })
        .getByText('accepted', { exact: true }),
    ).toBeVisible(ready);
    const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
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
    await page.getByRole('button', { name: '4×', exact: true }).click();
    const rate = page.getByText('Requested rate', { exact: true }).locator('..').locator('strong');
    await expect(rate).toHaveText('4×');
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
      ready,
    );
    const crossing = (await position.textContent())!.match(/X (-?[\d.]+), Z (-?[\d.]+) m/)!;
    expect(Math.hypot(Number(crossing[1]) - gate.x, Number(crossing[2]) - gate.z)).toBeLessThan(
      1.35,
    );
    await page
      .getByRole('button', {
        name: route === 'west' ? 'Overlook' : 'Close inspection',
        exact: true,
      })
      .click();
    await canvas.screenshot({ path: info.outputPath(`inhabited-village-${route}-gate.png`) });
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(position).toHaveText('X 0.00, Z 2.00 m', ready);
    await expect(page.locator('.command-preview__movement-status')).toHaveText('arrived', ready);
    await expect(
      page.getByText('Preferred formation', { exact: true }).locator('..').locator('dd'),
    ).toContainText('6 files');
    await page.getByRole('link', { name: 'Restart Inhabited Village', exact: true }).click();
    await expect(group).toHaveValue('reed-wall', ready);
    await expect(position).toHaveText('X 0.00, Z -20.00 m', ready);
    expect(errors).toEqual([]);
  });
}
