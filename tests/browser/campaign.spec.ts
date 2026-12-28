import { expect, test, type Page } from '@playwright/test';

async function issueEngage(page: Page, groupIds: readonly string[]) {
  const group = page.getByLabel('Selected group');
  const engage = page.getByRole('button', { name: 'Engage nearby' });
  for (const groupId of groupIds) {
    await group.selectOption(groupId);
    await engage.click();
  }
}

async function finishBattle(page: Page, groups: readonly string[]) {
  await issueEngage(page, groups);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const objective = page.getByRole('region', { name: 'Battle objective' });
  await expect(objective.getByRole('heading', { name: /Victory|Defeat|Draw/ })).toBeVisible({
    timeout: 180_000,
  });
  await expect(page.getByRole('link', { name: 'Continue Reed March' })).toBeVisible({
    timeout: 30_000,
  });
}

test('plays the Reed victory branch through two authoritative campaign battles', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=campaign&renderer=webgl');
  await expect(page.getByRole('heading', { name: 'Reed March' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The Meadow' })).toBeVisible();
  await expect(page.getByText('No battles recorded yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Start Reed March' }).click();

  await expect(page).toHaveURL(/mode=command&arena=skirmish&campaignRun=.+&campaignAttempt=.+/);
  await expect(page.getByText('Reed versus Hill · 12 versus 12 · CPU opponent')).toBeVisible({
    timeout: 45_000,
  });
  await finishBattle(page, ['reed-wall', 'reed-reserve']);
  await expect(
    page
      .getByRole('region', { name: 'Battle objective' })
      .getByRole('heading', { name: 'Victory' }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Continue Reed March' }).click();
  await expect(page).toHaveURL(/mode=campaign/);
  await expect(page.getByRole('heading', { name: 'Cliff Hamlet' })).toBeVisible();
  const journal = page.getByRole('region', { name: 'Journal' });
  await expect(journal).toContainText('The Meadow');
  await expect(journal).toContainText('Reed victory');
  await page.getByRole('button', { name: 'Start chapter' }).click();

  await expect(page).toHaveURL(/mode=command&arena=cliff-hamlet&campaignRun=.+&campaignAttempt=.+/);
  await expect(page.getByText('Cliff Hamlet', { exact: true })).toBeVisible({ timeout: 45_000 });
  await finishBattle(page, ['reed-wall', 'reed-reserve']);

  await page.getByRole('link', { name: 'Continue Reed March' }).click();
  await expect(page.getByText('Campaign complete')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The road remains contested' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Journal' }).locator('li')).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'The road remains contested' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Journal' }).locator('li')).toHaveCount(2);
  await page.getByText('Start a new march', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Journal' }).locator('li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Begin new run' }).click();
  await expect(page.getByRole('heading', { name: 'The Meadow' })).toBeVisible();
  await expect(page.getByText('No battles recorded yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'The Meadow' })).toBeVisible();
  await expect(page.getByText('No battles recorded yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('rejects a second page and a modified campaign battle URL', async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=campaign&renderer=webgl');
  await page.getByRole('button', { name: 'Start Reed March' }).click();
  await expect(page.getByLabel('Selected group')).toBeVisible({ timeout: 45_000 });
  const claimedUrl = page.url();

  const duplicate = await context.newPage();
  await duplicate.goto(claimedUrl);
  await expect(
    duplicate.getByRole('heading', { name: 'Campaign battle unavailable' }),
  ).toBeVisible();
  await expect(duplicate.getByRole('alert')).toContainText(/already active|stale|available/i);

  const changed = await context.newPage();
  const modified = new URL(claimedUrl);
  modified.searchParams.set('size', '40');
  await changed.goto(modified.toString());
  await expect(changed.getByRole('heading', { name: 'Campaign battle unavailable' })).toBeVisible();
  await expect(changed.getByRole('alert')).toContainText('do not accept the “size” option');
});

test('shows a retryable recovery state when campaign storage is unavailable', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
  });
  await page.goto('/?mode=campaign');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Campaign storage is unavailable in this browser.');
  await expect(page.getByRole('button', { name: 'Retry campaign storage' })).toBeVisible();
  expect(errors).toEqual([]);
});
