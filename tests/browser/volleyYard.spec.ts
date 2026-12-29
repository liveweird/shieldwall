import { expect, test, type Page } from '@playwright/test';

function focusCounts(page: Page) {
  return page
    .getByRole('list', { name: 'Archer focus' })
    .locator('[data-focus-target]')
    .evaluateAll((nodes) => {
      const counts: Record<string, number> = {};
      for (const node of nodes) {
        const target = node.getAttribute('data-focus-target')!;
        counts[target] = (counts[target] ?? 0) + 1;
      }
      return counts;
    });
}

async function startVolley(page: Page) {
  const commands = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-volley-line');
  await page.getByRole('button', { name: 'Shoot visible targets', exact: true }).click();
  await expect(commands.getByText('accepted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(commands.getByText('executed', { exact: true })).toBeVisible();
}

test('distributes a live Worker volley and converges when the side lanes are screened', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=clearance-trial&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Volley Yard', exact: true }).click();
  await expect(page).toHaveURL(/arena=volley-yard.*renderer=webgl/);
  await expect(page.getByText('Volley Yard · Comparable shots')).toBeVisible();

  await startVolley(page);
  const spread = {
    'hill-volley-center-1': 2,
    'hill-volley-left-1': 2,
    'hill-volley-right-1': 2,
  };
  await expect.poll(() => focusCounts(page)).toEqual(spread);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => focusCounts(page)).toEqual(spread);
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.screenshot({ path: test.info().outputPath('volley-yard-distributed.png') });

  await page.getByRole('combobox', { name: 'Shooting lanes' }).selectOption('one-clear');
  await expect(page.getByText('Volley Yard · One clear lane')).toBeVisible();
  await startVolley(page);
  await expect.poll(() => focusCounts(page)).toEqual({ 'hill-volley-center-1': 6 });
  const archer = page
    .getByRole('list', { name: 'Archer focus' })
    .locator('[data-archer-id]')
    .first();
  await expect(archer).toContainText('waiting', { timeout: 15_000 });
  await expect(page.getByRole('region', { name: 'Volley Yard controls' })).toBeVisible();
  expect(errors).toEqual([]);
});
