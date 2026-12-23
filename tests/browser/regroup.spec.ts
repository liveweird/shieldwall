import { expect, test, type Locator, type Page } from '@playwright/test';

function detail(page: Page, label: string): Locator {
  return page.getByText(label, { exact: true }).locator('..').locator('dd');
}

async function rosterRows(page: Page): Promise<string[]> {
  return (await page.locator('.command-preview__member-list label').allTextContents()).sort();
}

test('splits and merges authoritative groups while paused without moving warriors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const normalRate = page.getByRole('button', { name: '1×', exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const selectedGroup = page.getByLabel('Selected group');
  const sourceGroup = page.getByLabel('Source group');
  const rosterPanel = page
    .getByRole('heading', { name: 'Own group roster' })
    .locator('..')
    .locator('..');
  const groupCount = rosterPanel.locator(':scope > span');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const latestLifecycle = lifecycle.locator('li').first();

  await expect(selectedGroup).toHaveValue('reed-line', { timeout: 45_000 });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(tick).toHaveText('0');
  await expect(groupCount).toHaveText('2 groups');
  await expect(detail(page, 'Members')).toHaveText('8');
  await expect(detail(page, 'Revision')).toHaveText('1');
  await page.getByText('Manage groups', { exact: true }).click();
  const originalLinePositions = await rosterRows(page);

  await page.getByLabel('New group name').fill('scouts');
  await expect(page.getByText(/Full ID: detachment-0-scouts/)).toBeVisible();
  await page.getByRole('checkbox', { name: /^reed-1\b/ }).check();
  await selectedGroup.selectOption('reed-reserve');
  await selectedGroup.selectOption('reed-line');
  await expect(page.getByRole('checkbox', { name: /^reed-1\b/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /^reed-1\b/ }).check();
  await page.getByRole('checkbox', { name: /^reed-2\b/ }).check();
  await page.getByRole('button', { name: 'Split selected members' }).click();

  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText(
    'Split 2 members from reed-line r1 into detachment-0-scouts',
  );
  await expect(page.getByText(/Pending group change for tick 1/)).toBeVisible();
  await expect(groupCount).toHaveText('2 groups');
  await expect(detail(page, 'Members')).toHaveText('8');
  await expect(detail(page, 'Revision')).toHaveText('1');
  await expect(tick).toHaveText('0');
  expect(await rosterRows(page)).toEqual(originalLinePositions);

  await normalRate.click();
  await expect(latestLifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(groupCount).toHaveText('3 groups');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedGroup).toHaveValue('detachment-0-scouts');
  await expect(detail(page, 'Members')).toHaveText('2');
  await expect(detail(page, 'Revision')).toHaveText('1');
  expect(await rosterRows(page)).toEqual(
    originalLinePositions.filter((row) => row.startsWith('reed-1') || row.startsWith('reed-2')),
  );

  await selectedGroup.selectOption('reed-line');
  await expect(detail(page, 'Members')).toHaveText('6');
  await expect(detail(page, 'Revision')).toHaveText('2');
  const retainedPositions = await rosterRows(page);
  const pausedTick = await tick.textContent();
  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('Holding position · reed-line r2');
  await expect(tick).toHaveText(pausedTick!);
  expect(await rosterRows(page)).toEqual(retainedPositions);
  await normalRate.click();
  await expect(latestLifecycle.getByText('executed', { exact: true })).toBeVisible();
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  expect(await rosterRows(page)).toEqual(retainedPositions);

  await sourceGroup.selectOption('detachment-0-scouts');
  await page.getByRole('button', { name: 'Merge into selected group' }).click();
  await expect(latestLifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(latestLifecycle).toContainText('Merge detachment-0-scouts r1 into reed-line r2');
  await expect(groupCount).toHaveText('3 groups');
  await expect(detail(page, 'Members')).toHaveText('6');
  await expect(detail(page, 'Revision')).toHaveText('2');
  expect(await rosterRows(page)).toEqual(retainedPositions);

  await normalRate.click();
  await expect(latestLifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(groupCount).toHaveText('2 groups');
  await pause.click();
  await expect(selectedGroup).toHaveValue('reed-line');
  await expect(detail(page, 'Members')).toHaveText('8');
  await expect(detail(page, 'Revision')).toHaveText('3');
  await expect(selectedGroup.locator('option[value="detachment-0-scouts"]')).toHaveCount(0);
  expect(await rosterRows(page)).toEqual(originalLinePositions);
  expect(errors).toEqual([]);
});
