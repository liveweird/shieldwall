import { expect, test, type Page } from './battlefieldTest.js';
import { visibleWarriorMeshes } from './warriorMeshes.js';

const ready = { timeout: 45_000 };
const reserveId = 'reed-stance-reserve-1';
const shieldId = 'battlefield-shield-3';

function controls(page: Page) {
  const trial = page.getByRole('region', { name: 'Shield recovery trial' });
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  return {
    trial,
    pickup: rail.getByRole('button', { name: 'Pick up shield', exact: true }),
    ground: trial.getByRole('list', { name: 'Visible shields on the ground' }),
    shield: trial.getByText('Reserve shield', { exact: true }).locator('..').locator('dd'),
    orders: page.getByRole('region', { name: 'Command lifecycle' }),
  };
}

async function selectReserve(page: Page) {
  await page.getByLabel('Selected group').selectOption('reed-stance-reserve', ready);
  await page.getByLabel('Inspect warrior').selectOption(reserveId, ready);
}

async function playToCheckpoint(page: Page, tick: number) {
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(
    page.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
  ).toHaveText(String(tick), ready);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function orderRecovery(page: Page) {
  await page.goto('/?mode=command&arena=shield-pickup&renderer=webgl');
  await selectReserve(page);
  const { pickup, ground, shield, orders } = controls(page);
  await expect(shield).toHaveText('None');
  await expect(pickup).toBeDisabled();
  await expect(pickup).toHaveAccessibleDescription('No visible shield to pick up.');
  await expect(pickup.locator('svg[aria-hidden="true"]')).toBeVisible();
  await playToCheckpoint(page, 9);
  const item = ground.getByRole('listitem');
  await expect(item).toHaveAttribute('data-ground-shield-id', shieldId);
  await expect(item).toContainText('Dropped at tick 9');
  await expect(pickup).toBeEnabled();
  await pickup.click();
  await expect(pickup).toBeDisabled();
  await expect(pickup).toHaveAccessibleDescription('A shield pickup is pending.');
  await pickup.press('Enter');
  await expect(orders.getByRole('listitem')).toHaveCount(1);
}

test('recovers the wounded defender’s exact shield through the command rail', async ({ page }) => {
  await orderRecovery(page);
  const { pickup, ground, shield, trial, orders } = controls(page);
  await playToCheckpoint(page, 15);
  await expect(trial.getByRole('status')).toContainText('Finishes at tick 27');
  await expect(pickup).toHaveAccessibleDescription('The selected warrior is picking up a shield.');
  await expect(ground.getByRole('listitem')).toHaveAttribute('data-ground-shield-id', shieldId);
  await expect(shield).toHaveText('None');
  await playToCheckpoint(page, 27);
  await expect(ground).toHaveCount(0);
  await expect(shield).toHaveText('Norse round shield');
  await expect(pickup).toHaveAccessibleDescription(
    'The selected warrior already carries a shield.',
  );
  const recovery = orders
    .getByRole('listitem')
    .filter({ hasText: `Pick up ${shieldId} · ${reserveId}` });
  await expect(recovery.getByText('executed', { exact: true })).toBeVisible();
});

for (const [layout, label, reason] of [
  ['blocked', 'Obstructed reach', 'The path to the shield is blocked.'],
  ['weak-grip', 'Wounded shield arm', 'The selected warrior cannot grip this shield.'],
] as const) {
  test(`${layout} leaves the shield on the ground and gives a disabled reason`, async ({
    page,
  }) => {
    await page.goto('/?mode=command&arena=shield-pickup&renderer=webgl');
    const condition = page.getByRole('combobox', { name: 'Recovery conditions' });
    await condition.selectOption(layout);
    await expect(condition.locator('option:checked')).toHaveText(label);
    await selectReserve(page);
    await playToCheckpoint(page, 9);
    const { pickup, ground, shield, orders } = controls(page);
    await expect(ground.getByRole('listitem')).toHaveAttribute('data-ground-shield-id', shieldId);
    await expect(pickup).toBeDisabled();
    await expect(pickup).toHaveAccessibleDescription(reason);
    await pickup.press('Enter');
    await expect(orders.getByRole('listitem')).toHaveCount(0);
    await expect(shield).toHaveText('None');
  });
}

test('fits the recovered shield at both warrior detail levels @dev-renderer', async ({ page }) => {
  await orderRecovery(page);
  const visibleShields = () => visibleWarriorMeshes(page, reserveId, ['Shield', 'StowedShield']);
  const projection = page.locator(`output[data-entity-id="${reserveId}"]`);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', ready);
  await expect.poll(visibleShields, ready).toEqual([]);
  await playToCheckpoint(page, 15);
  await playToCheckpoint(page, 27);
  await expect.poll(visibleShields, ready).toEqual(['Shield']);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low', ready);
  await expect.poll(visibleShields, ready).toEqual(['Shield']);
});
