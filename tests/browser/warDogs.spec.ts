import { expect, test, type Page } from '@playwright/test';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';

const labels = ['Follow dog', 'Hold dog', 'Release dog', 'Recall dog'] as const;

function dogButton(page: Page, name: (typeof labels)[number]) {
  return page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name, exact: true });
}

test('commands a trained dog from the rail and greys orders outside handler range', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await installBattleClockCheckpoint(page);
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

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  for (const label of labels) {
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(1);
    await expect(dogButton(page, label).locator('svg[aria-hidden="true"]')).toBeVisible();
  }
  await dogButton(page, 'Follow dog').click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await dogButton(page, 'Hold dog').click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle.getByText('cancelled', { exact: true })).toHaveCount(1);
  await expect(tick).toHaveText('0');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following');
  await advanceBattleToTick(page, 4, '1×');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'holding');

  const pausedTick = await animalStatus.getAttribute('data-animal-observed-tick');
  const pausedPhase = await animalStatus.getAttribute('data-animal-gait-phase');
  await page.waitForTimeout(500);
  await expect(animalStatus).toHaveAttribute('data-animal-observed-tick', pausedTick!);
  await expect(animalStatus).toHaveAttribute('data-animal-gait-phase', pausedPhase!);

  await dogButton(page, 'Release dog').click();
  await advanceBattleToTick(page, 20, '1×');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'released');
  await dogButton(page, 'Recall dog').click();
  await advanceBattleToTick(page, 24, '1×');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'recalling');
  await expect(status).toContainText(/Listening to handler/);

  const executedDogOrder = (name: string) =>
    lifecycle
      .getByRole('listitem')
      .filter({ hasText: `${name} reed-war-dog-1` })
      .getByText('executed', { exact: true });
  await expect(executedDogOrder('Recall')).toBeVisible();
  await dogButton(page, 'Follow dog').click();
  await advanceBattleToTick(page, 28, '1×');
  await expect(executedDogOrder('Follow')).toBeVisible();
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following');
  await dogButton(page, 'Hold dog').click();
  await advanceBattleToTick(page, 32, '1×');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'holding');
  await expect(status).toContainText('Listening to handler');
  await page.getByLabel('Destination X').fill('17');
  await page.getByLabel('Destination Z').fill('10');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  // The moving handler is beyond command range by this tick, before the battle ends.
  await advanceBattleToTick(page, 360, '4×');
  await expect(status).toHaveAttribute('data-war-dog-mode', 'holding');
  await expect(status).toContainText('Out of command');
  await expect(
    lifecycle
      .getByRole('listitem')
      .filter({ hasText: 'Move to X 17, Z 10 · reed-handler r1' })
      .getByText('executed', { exact: true }),
  ).toBeVisible();
  const count = await lifecycle.getByRole('listitem').count();
  for (const label of labels) {
    await expect(dogButton(page, label)).toBeDisabled();
    await expect(dogButton(page, label)).toHaveAccessibleDescription(
      'A selected dog is out of command.',
    );
  }
  await dogButton(page, 'Recall dog').press('Enter');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(count);

  await layout.selectOption('screened');
  await expect(page).toHaveURL(/arena=war-dogs.*war-dog-layout=screened.*renderer=webgl/);
  await expect(page.getByText('War dog handling · Sight screen')).toBeVisible();
  await expect(page.getByText('same handler, dog and opponent', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('offers no dog orders to a mixed handler and infantry selection', async ({ page }) => {
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const group = page.getByLabel('Selected group');
  const projection = page.locator('[data-camera-z]');
  async function point(groupId: string, warriorId: string) {
    await group.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }
  const handler = await point('reed-handler', 'reed-handler-1');
  await expect(dogButton(page, 'Release dog')).toBeEnabled();
  const line = await point('reed-line-1', 'reed-line-1');
  await canvas.press('Escape');
  await page.mouse.move(Math.min(handler.x, line.x) - 12, Math.min(handler.y, line.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(handler.x, line.x) + 12, Math.max(handler.y, line.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText(/^[2-5] groups selected$/)).toBeVisible();
  for (const label of labels) await expect(dogButton(page, label)).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByRole('listitem'),
  ).toHaveCount(0);
});

test('blocks dog orders for the source of a pending merge until the new group is observed', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  const group = page.getByLabel('Selected group');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(pause).toHaveAttribute('aria-pressed', 'true', { timeout: 45_000 });
  await group.selectOption('reed-line-1');
  await page.getByText('Manage groups', { exact: true }).click();
  await page.getByLabel('Source group').selectOption('reed-handler');
  await page.getByRole('button', { name: 'Merge into selected group', exact: true }).click();
  const merge = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Merge reed-handler r1 into reed-line-1 r1' });
  await expect(merge.getByText('accepted', { exact: true })).toBeVisible();

  await group.selectOption('reed-handler');
  const hold = dogButton(page, 'Hold dog');
  await expect(hold).toBeDisabled();
  await expect(hold).toHaveAccessibleDescription('Wait for the selected group change to finish.');
  await hold.press('Enter');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(merge.getByText('executed', { exact: true })).toBeVisible();
  await pause.click();
  await group.selectOption('reed-line-1');
  await expect(hold).toBeEnabled();
  await hold.click();
  await expect(
    lifecycle
      .getByRole('listitem')
      .filter({ hasText: 'Hold reed-war-dog-1 · reed-line-1 r2' })
      .getByText('accepted', { exact: true }),
  ).toBeVisible();
});
