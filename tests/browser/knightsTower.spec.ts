import { expect, test, type Page } from '@playwright/test';

const timeout = { timeout: 90_000 };

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

test('brings the same company through the Knight’s Tower gate, room and fighting deck', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => performance.setResourceTimingBufferSize(1_500));
  await page.goto('/?mode=command&arena=knights-tower&renderer=webgl');
  await expect(page.getByText('Knight’s Tower · Fortified courtyard')).toBeVisible(timeout);
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-deck-archer', timeout);
  await expect(page.locator('[data-walkable-platforms]')).toHaveAttribute(
    'data-walkable-stairs',
    '1',
    timeout,
  );
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const source = performance
            .getEntriesByType('resource')
            .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
          if (!source) return null;
          const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
          const meshes = EngineStore.LastCreatedScene?.meshes.filter((mesh) => mesh.isEnabled());
          if (!meshes) return null;
          return {
            gate: meshes.filter(({ name }) => name.startsWith('obstacle-knights-tower-pier-'))
              .length,
            storehouse: meshes.some(({ name }) => name === 'knights-tower-storehouse'),
            well: meshes.some(({ name }) => name === 'stone-well-knights-tower-well'),
          };
        }),
      timeout,
    )
    .toEqual({ gate: 2, storehouse: true, well: true });

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-overlook.png') });
  const position = detail(page, 'Group position');
  await page.getByRole('button', { name: 'Move into the courtyard', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);

  await page.getByRole('button', { name: 'Enter the tower room', exact: true }).click();
  await expect(position).toHaveText('X 0.00, Z 0.60 m · Y 0.00 m', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await page.getByRole('button', { name: 'Climb to the fighting deck', exact: true }).click();
  await expect(position).toHaveText('X -0.75, Z 0.00 m · Y 3.00 m', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Raised platform', timeout);
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Inspect warrior').selectOption('reed-deck-archer');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(page.locator('output[data-entity-id="reed-deck-archer"]')).toHaveAttribute(
    'data-warrior-detail',
    'high',
    timeout,
  );
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-deck.png') });
  await page.getByRole('button', { name: 'Move into the courtyard', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m', timeout);
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await expect(detail(page, 'Movement')).toHaveText('arrived', timeout);
  await expect(detail(page, 'Members')).toHaveText('2');
  expect(errors).toEqual([]);
});
