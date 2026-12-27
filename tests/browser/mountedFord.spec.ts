import { expect, test } from '@playwright/test';

test('previews mounted water depth and splits a blocked mixed group before crossing', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=mounted-ford&renderer=webgl');
  await expect(page.getByText('Mounted ford · Crossing drill')).toBeVisible();
  await expect
    .poll(async () =>
      Number(
        await page
          .locator('[data-terrain-water-triangles]')
          .getAttribute('data-terrain-water-triangles'),
      ),
    )
    .toBeGreaterThan(0);

  const group = page.getByLabel('Selected group');
  const mount = page.getByRole('button', { name: 'Mount horse' });
  const phase = page.locator('[data-mount-phase]');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const run = page.getByRole('button', { name: '4×', exact: true });
  const preview = page.getByRole('button', { name: 'Preview route' });
  const move = page.getByRole('button', { name: 'Issue move' });
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await group.selectOption('reed-rider');
  await page.getByLabel('Destination Z').fill('0');
  await preview.click();
  await expect(page.getByText('Unreachable in known terrain', { exact: true })).toBeVisible();

  await mount.click();
  await run.click();
  await expect(phase).toHaveAttribute('data-mount-phase', 'mounted');
  await pause.click();
  await preview.click();
  await expect(page.getByText('Formation-width route', { exact: true })).toBeVisible();

  await page.getByText('Manage groups', { exact: true }).click();
  await page.getByLabel('Source group').selectOption('reed-foot');
  await page.getByRole('button', { name: 'Merge into selected group' }).click();
  await run.click();
  await expect(group.locator('option[value="reed-rider"]')).toHaveText('reed-rider · 2 members');
  await pause.click();
  await page.getByLabel('Destination Z').fill('-10');
  await preview.click();
  await expect(page.getByText('Split mounted riders from infantry to issue a move')).toBeVisible();
  await move.click();
  await run.click();
  await expect(movement).toContainText('blocked');
  await pause.click();

  await page.getByLabel('New group name').fill('mounted');
  await page.getByRole('checkbox', { name: /^reed-rider-1\b/ }).check();
  await page.getByRole('button', { name: 'Split selected members' }).click();
  await run.click();
  await expect(group).toHaveValue('detachment-0-mounted');
  await pause.click();
  await preview.click();
  await expect(page.getByText('Formation-width route', { exact: true })).toBeVisible();
  await move.click();
  await run.click();
  await expect(movement).toHaveText('arrived', { timeout: 75_000 });
  await expect(phase).toHaveAttribute('data-mount-phase', 'mounted');
  expect(errors).toEqual([]);
});
