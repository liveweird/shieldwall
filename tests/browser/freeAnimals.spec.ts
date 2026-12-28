import { expect, test, type Locator } from '@playwright/test';

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

async function animalMeshCounts(status: Locator) {
  return status.evaluate((element) => ({
    remembered: Number(element.getAttribute('data-animal-last-seen')),
    markerMeshes: Number(element.getAttribute('data-animal-marker-meshes')),
    liveMeshes: Number(element.getAttribute('data-animal-live-meshes')),
    shadowCasters: Number(element.getAttribute('data-animal-shadow-casters')),
    allMeshes: Number(element.getAttribute('data-animal-meshes')),
    horseOption: Boolean(
      element.ownerDocument.querySelector(
        'select[aria-label="Inspect animal"] option[value="yard-horse"]',
      ),
    ),
  }));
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
  await page.getByText('Field briefing', { exact: true }).click();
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
      const { liveMeshes, shadowCasters } = await animalMeshCounts(status);
      return liveMeshes === shadowCasters && liveMeshes > 0;
    })
    .toBe(true);

  const firstTick = await numericAttribute(status, 'data-animal-observed-tick');
  const firstPhase = await numericAttribute(status, 'data-animal-gait-phase');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(() => numericAttribute(status, 'data-animal-observed-tick'))
    .toBeGreaterThan(firstTick);
  await expect.poll(() => numericAttribute(status, 'data-animal-gait-phase')).not.toBe(firstPhase);

  await expect(async () => {
    const { remembered, markerMeshes, liveMeshes, shadowCasters, allMeshes, horseOption } =
      await animalMeshCounts(status);
    expect(horseOption).toBe(false);
    expect(remembered).toBeGreaterThan(0);
    expect(markerMeshes).toBe(remembered * 2);
    expect(liveMeshes).toBe(shadowCasters);
    expect(allMeshes).toBe(liveMeshes + markerMeshes);
  }).toPass({ timeout: 60_000 });
  await page.screenshot({ path: test.info().outputPath('free-animals-last-seen.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');

  await page.getByRole('link', { name: 'Restart free animals drill' }).click();
  await expect
    .poll(() => numericAttribute(status, 'data-animal-visible'), { timeout: 45_000 })
    .toBeGreaterThan(0);
  await expect(status).toHaveAttribute('data-animal-last-seen', '0');
  await expect(status).toHaveAttribute('data-animal-pickable-meshes', '0');
  expect(errors).toEqual([]);
});
