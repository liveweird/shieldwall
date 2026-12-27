import { expect, test, type Locator } from '@playwright/test';

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

test('renders only observed free animals and replaces lost geometry with memory markers', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=free-animals&renderer=webgl');
  await expect(page).toHaveURL(/arena=free-animals.*renderer=webgl/);
  await expect(page.getByText('Free animals · Observation lifecycle drill')).toBeVisible();
  await expect(page.getByLabel('Observation policy')).toContainText('directional line of sight');
  await expect(
    page.getByText('Move the Reed observer to reveal animals around cover.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart free animals drill' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hazard reaction drill →' })).toHaveAttribute(
    'href',
    /arena=free-animals.*animal-drill=hazard.*renderer=webgl/,
  );
  const status = page.getByRole('status', { name: 'Observed animal status' });
  await expect(status).toContainText(/Observed animals: \d+ visible, \d+ last seen/, {
    timeout: 45_000,
  });
  await expect.poll(() => numericAttribute(status, 'data-animal-visible')).toBeGreaterThan(0);
  const inspector = page.getByRole('combobox', { name: 'Inspect animal' });
  await expect(inspector.locator('option[value="yard-horse"]')).toHaveCount(1);
  await inspector.selectOption('yard-horse');
  await page.screenshot({ path: test.info().outputPath('free-animals-horse-inspection.png') });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  await expect
    .poll(async () => {
      const liveMeshes = await numericAttribute(status, 'data-animal-live-meshes');
      const shadowCasters = await numericAttribute(status, 'data-animal-shadow-casters');
      return liveMeshes === shadowCasters && liveMeshes > 0;
    })
    .toBe(true);

  const firstTick = await numericAttribute(status, 'data-animal-observed-tick');
  const firstPhase = await numericAttribute(status, 'data-animal-gait-phase');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect
    .poll(() => numericAttribute(status, 'data-animal-observed-tick'))
    .toBeGreaterThan(firstTick);
  await expect.poll(() => numericAttribute(status, 'data-animal-gait-phase')).not.toBe(firstPhase);

  await expect
    .poll(
      async () => ({
        horseOptions: await inspector.locator('option[value="yard-horse"]').count(),
        remembered: (await numericAttribute(status, 'data-animal-last-seen')) > 0,
      }),
      { timeout: 60_000 },
    )
    .toEqual({ horseOptions: 0, remembered: true });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  const remembered = await numericAttribute(status, 'data-animal-last-seen');
  const markerMeshes = await numericAttribute(status, 'data-animal-marker-meshes');
  const liveMeshes = await numericAttribute(status, 'data-animal-live-meshes');
  const shadowCasters = await numericAttribute(status, 'data-animal-shadow-casters');
  expect(markerMeshes).toBe(remembered * 2);
  expect(liveMeshes).toBe(shadowCasters);
  expect(await numericAttribute(status, 'data-animal-meshes')).toBe(liveMeshes + markerMeshes);
  await page.screenshot({ path: test.info().outputPath('free-animals-last-seen.png') });

  await page.getByRole('link', { name: 'Restart free animals drill' }).click();
  await expect
    .poll(() => numericAttribute(status, 'data-animal-visible'), { timeout: 45_000 })
    .toBeGreaterThan(0);
  await expect(status).toHaveAttribute('data-animal-last-seen', '0');
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  expect(errors).toEqual([]);
});
