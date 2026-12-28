import { expect, test, type Page } from '@playwright/test';

const moves = [
  { groupId: 'reed-north-line', x: '-0.9', z: '-8' },
  { groupId: 'reed-south-line', x: '0.9', z: '8' },
] as const;

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

async function issueBothCrossingOrders(page: Page) {
  const selected = page.getByLabel('Selected group');
  for (const [index, move] of moves.entries()) {
    await selected.selectOption(move.groupId);
    await page.getByLabel('Destination X').fill(move.x);
    await page.getByLabel('Destination Z').fill(move.z);
    if (index === 0) {
      await page.getByRole('button', { name: 'Preview route' }).click();
      await expect(page.getByText(/Travel cost/)).toBeVisible();
    }
    await page.getByRole('button', { name: 'Issue move' }).click();
  }
}

async function expectBothArrived(page: Page) {
  const selected = page.getByLabel('Selected group');
  const movement = detail(page, 'Movement');
  const position = detail(page, 'Group position');
  for (const move of moves) {
    await selected.selectOption(move.groupId);
    await expect(movement).toHaveText('arrived', { timeout: 150_000 });
    await expect(position).toHaveText(
      `X ${Number(move.x).toFixed(2)}, Z ${Number(move.z).toFixed(2)} m`,
    );
    await expect(page.getByLabel('Files per rank')).toHaveValue('2');
  }
}

test('exchanges both lines through the narrow ford and wide shallows', async ({ page }) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=shallow-crossing&renderer=webgl');
  await expect(page.getByText('Shallow Crossing · Narrow ford')).toBeVisible();
  const conditions = page.getByRole('region', { name: 'Shallow Crossing conditions' });
  const layout = page.getByRole('combobox', { name: 'Shallow crossing' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(conditions).toHaveAttribute('data-authored-bed-width-meters', '1.4');
  await expect(layout).toHaveValue('narrow');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-north-line', {
    timeout: 45_000,
  });
  await issueBothCrossingOrders(page);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expectBothArrived(page);

  await layout.selectOption('wide');
  await expect(page).toHaveURL(/crossing-layout=wide/);
  await expect(page.getByText('Shallow Crossing · Wide shallows')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Shallow Crossing conditions' })).toHaveAttribute(
    'data-authored-bed-width-meters',
    '9',
  );
  await expect(tick).toHaveText('0');
  await issueBothCrossingOrders(page);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expectBothArrived(page);
  expect(errors).toEqual([]);
});

test('exchanges both lines through the single shared lane and switches layout', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=shallow-crossing&crossing-layout=single&renderer=webgl');
  await expect(page.getByText('Shallow Crossing · Single lane')).toBeVisible();
  const conditions = page.getByRole('region', { name: 'Shallow Crossing conditions' });
  const layout = page.getByRole('combobox', { name: 'Shallow crossing' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(conditions).toHaveAttribute('data-authored-bed-width-meters', '0.8');
  await expect(conditions).toContainText('one shared lane');
  await expect(layout).toHaveValue('single');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-north-line', {
    timeout: 45_000,
  });

  await issueBothCrossingOrders(page);
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expectBothArrived(page);

  await layout.selectOption('wide');
  await expect(page).toHaveURL((url) => url.searchParams.get('crossing-layout') === 'wide');
  await expect(page.getByText('Shallow Crossing · Wide shallows')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Shallow crossing' })).toHaveValue('wide');
  await expect(tick).toHaveText('0');
  expect(errors).toEqual([]);
});
