import { expect, test, type Locator } from '@playwright/test';

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

test('presents the neutral paced dromedary across matched yard layouts', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=dromedary&renderer=webgl');
  await expect(page.getByText('Dromedary Yard · Narrow passage')).toBeVisible();
  const layout = page.getByRole('combobox', { name: 'Yard layout' });
  await expect(layout).toHaveValue('narrow');
  const roster = page.getByLabel('Selected group');
  await expect(roster.locator('option[value="reed-dromedary-watch"]')).toHaveCount(1);
  await expect(roster.locator('option[value="hill-dromedary-watch"]')).toHaveCount(0);

  const readout = page.getByRole('status', { name: 'Dromedary observation' });
  await expect(readout).toHaveAttribute('data-dromedary-visibility', 'visible', {
    timeout: 45_000,
  });
  await expect(readout).toHaveAttribute('data-dromedary-gait', 'stand');
  await expect(readout).toContainText('Neutral dromedary · Visible · stand');
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  await expect(animalStatus).toHaveAttribute('data-animal-entity-id', 'yard-dromedary');
  await expect(animalStatus).toHaveAttribute('data-animal-species', 'dromedary');
  await expect(animalStatus).toHaveAttribute('data-animal-gait', 'stand');
  const firstTick = await numericAttribute(animalStatus, 'data-animal-observed-tick');
  const firstPhase = await numericAttribute(animalStatus, 'data-animal-gait-phase');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(readout).toHaveAttribute('data-dromedary-gait', 'pace');
  await expect(readout).toContainText('Neutral dromedary · Visible · pace');
  await expect(animalStatus).toHaveAttribute('data-animal-gait', 'pace');
  await expect
    .poll(() => numericAttribute(animalStatus, 'data-animal-observed-tick'))
    .toBeGreaterThan(firstTick);
  await expect
    .poll(() => numericAttribute(animalStatus, 'data-animal-gait-phase'))
    .not.toBe(firstPhase);
  const inspector = page.getByRole('combobox', { name: 'Inspect animal' });
  await expect(inspector.locator('option[value="yard-dromedary"]')).toContainText(
    'Dromedary · yard-dromedary',
  );
  await inspector.selectOption('yard-dromedary');
  const battlefield = page.getByLabel('Tactical battlefield');
  await battlefield.screenshot({ path: test.info().outputPath('dromedary-rig.png') });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await layout.selectOption('wide');
  await expect(page).toHaveURL(/arena=dromedary.*dromedary-layout=wide/);
  await expect(page.getByText('Dromedary Yard · Wide yard')).toBeVisible();
  await expect(layout).toHaveValue('wide');
  await expect(readout).toHaveAttribute('data-dromedary-gait', 'stand', { timeout: 45_000 });
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(readout).toHaveAttribute('data-dromedary-gait', 'pace');
  await expect
    .poll(() => numericAttribute(animalStatus, 'data-animal-last-seen'), { timeout: 60_000 })
    .toBeGreaterThan(0);
  await expect(readout).toHaveAttribute('data-dromedary-visibility', 'last-seen');
  await expect(readout).toContainText('Neutral dromedary · Last seen · pace');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(inspector.locator('option[value="yard-dromedary"]')).toHaveCount(0);
  await battlefield.screenshot({ path: test.info().outputPath('dromedary-last-seen.png') });
  expect(errors).toEqual([]);
});
