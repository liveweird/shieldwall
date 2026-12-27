import { expect, test } from '@playwright/test';

test('commands a trained dog through hold, release, and recall', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=war-dogs&renderer=webgl');
  await expect(page.getByText('War dog handling · Open approach')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart war dog trial' })).toBeVisible();
  const layout = page.getByRole('combobox', { name: 'Trial layout' });
  await expect(layout).toHaveValue('open');

  const status = page.getByRole('status', { name: 'War dog status' });
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  const inspectAnimal = page.getByRole('combobox', { name: 'Inspect animal' });
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following', { timeout: 45_000 });
  await expect(inspectAnimal.locator('option[value="reed-war-dog-1"]')).toHaveCount(1);
  await inspectAnimal.selectOption('reed-war-dog-1');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await page.getByRole('button', { name: 'Hold dog' }).click();
  await expect(status).toHaveAttribute('data-war-dog-mode', 'holding');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await animalStatus.getAttribute('data-animal-observed-tick');
  const pausedPhase = await animalStatus.getAttribute('data-animal-gait-phase');
  await page.waitForTimeout(500);
  await expect(animalStatus).toHaveAttribute('data-animal-observed-tick', pausedTick!);
  await expect(animalStatus).toHaveAttribute('data-animal-gait-phase', pausedPhase!);

  await page.getByRole('button', { name: 'Release dog' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(status).toHaveAttribute('data-war-dog-mode', 'released');
  await page.getByRole('button', { name: 'Recall dog' }).click();
  await expect(status).toHaveAttribute('data-war-dog-mode', /recalling|following/);
  await expect(status).toContainText(/Listening to handler/);

  await layout.selectOption('screened');
  await expect(page).toHaveURL(/arena=war-dogs.*war-dog-layout=screened.*renderer=webgl/);
  await expect(page.getByText('War dog handling · Sight screen')).toBeVisible();
  await expect(page.getByText('same handler, dog and opponent', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});
