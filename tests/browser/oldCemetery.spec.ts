import { expect, test } from '@playwright/test';
import { trackWarriorMeshResources } from './warriorMeshes';

const ready = { timeout: 60_000 };
test.describe.configure({ timeout: 210_000 });

for (const { route, label, hidden } of [
  { route: 'chapel', label: 'Follow the chapel path', hidden: true },
  { route: 'graves', label: 'Walk between the graves', hidden: false },
]) {
  test(`marches the same Old Cemetery line via ${route}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await trackWarriorMeshResources(page);
    await page.goto('/?mode=command&arena=old-cemetery&renderer=webgl');
    await expect(page.getByText('Old Cemetery', { exact: true })).toBeVisible(ready);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-churchyard-line', ready);
    const visual = page.locator('[data-arena-art="old-cemetery"]');
    await expect(visual).toBeVisible(ready);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (hidden) {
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
              const colliders = meshes.filter(
                (mesh) =>
                  mesh.name.startsWith('obstacle-old-cemetery-') &&
                  mesh.isPickable &&
                  mesh.checkCollisions,
              );
              return {
                chapel: colliders.some(({ name }) => name === 'obstacle-old-cemetery-chapel'),
                graves: colliders.filter(({ name }) =>
                  name.startsWith('obstacle-old-cemetery-grave-'),
                ).length,
                piers: colliders.filter(({ name }) =>
                  name.startsWith('obstacle-old-cemetery-pier-'),
                ).length,
                dressedBatches: meshes.filter(({ name }) => name === 'old-cemetery-stonework')
                  .length,
              };
            }),
          ready,
        )
        .toEqual({ chapel: true, graves: 8, piers: 2, dressedBatches: 1 });
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: info.outputPath('old-cemetery-overlook.png') });
    }
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'Command lifecycle' })
        .getByText('accepted', { exact: true }),
    ).toBeVisible(ready);
    const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
    const visible = page
      .getByText('Visible enemies', { exact: true })
      .locator('..')
      .locator('strong');
    await position.evaluate(
      (node, pathX) => {
        const pause = [...document.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === 'Pause',
        );
        if (!pause) throw new Error('Missing pause control');
        const monitor = new MutationObserver(() => {
          const coordinates = node.textContent?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
          if (!coordinates) return;
          const x = Number(coordinates[1]);
          const z = Number(coordinates[2]);
          if (Math.abs(x - pathX) >= 0.6 || Math.abs(z) >= 0.45) return;
          pause.click();
          monitor.disconnect();
        });
        monitor.observe(node, { childList: true, characterData: true, subtree: true });
      },
      hidden ? -6.5 : 4.3,
    );
    await page.getByRole('button', { name: '1×', exact: true }).click();
    const rate = page.getByText('Requested rate', { exact: true }).locator('..').locator('strong');
    await expect(rate).toHaveText('1×');
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
      ready,
    );
    const midpoint = (await position.textContent())!.match(/X (-?[\d.]+), Z (-?[\d.]+) m/)!;
    expect(Math.abs(Number(midpoint[1]) - (hidden ? -6.5 : 4.3))).toBeLessThan(0.6);
    expect(Math.abs(Number(midpoint[2]))).toBeLessThan(0.72);
    await expect(visible).toHaveText(hidden ? '0' : '1');
    await page.getByLabel('Inspect warrior').selectOption('reed-churchyard-line-1');
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await canvas.screenshot({ path: info.outputPath(`old-cemetery-${route}.png`) });
    await page.getByRole('button', { name: '4×', exact: true }).click();
    await expect(position).toHaveText('X 0.00, Z 5.00 m', ready);
    await expect(page.locator('.command-preview__movement-status')).toHaveText('arrived', ready);
    expect(errors).toEqual([]);
  });
}
