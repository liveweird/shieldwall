import { expect, test, type Page } from './battlefieldTest.js';
import { visibleWarriorMeshes } from './warriorMeshes.js';

const ready = { timeout: 60_000 };
const defenderId = 'reed-stance-defender-1';
test.describe.configure({ timeout: 150_000 });

function comparison(page: Page) {
  const region = page.getByRole('region', { name: 'Shield drop comparison' });
  return {
    detail: (name: string) => region.getByText(name, { exact: true }).locator('..').locator('dd'),
    ground: region.getByRole('list', { name: 'Visible shields on the ground' }),
  };
}

async function groundBoard(page: Page, id: string) {
  return page.evaluate(async (id) => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const board = EngineStore.LastCreatedScene?.getMeshByName(`ground-shield-${id}-board`);
    if (!board) return null;
    return { enabled: board.isEnabled(), pickable: board.isPickable };
  }, id);
}

test('moves the shield from the injured warrior to one persistent ground object', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=shield-drop&renderer=webgl');
  const { ground, detail } = comparison(page);
  const projection = page.locator(`output[data-entity-id="${defenderId}"]`);
  const shieldMeshes = () => visibleWarriorMeshes(page, defenderId, ['Shield', 'StowedShield']);
  await expect(detail('Carried shield')).toHaveText('Norse round shield', ready);
  await page.getByLabel('Inspect warrior').selectOption(defenderId);
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high', ready);
  await expect.poll(shieldMeshes, ready).toEqual(['Shield']);
  const readiness = page.getByRole('region', { name: 'Warrior readiness' });
  const weapon = readiness.getByText('Weapon', { exact: true }).locator('..').locator('dd');
  const equippedBefore = await weapon.textContent();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail('First contact')).toHaveText('Tick 9 · hit · left arm', ready);
  await expect(detail('Shield hold')).toHaveText('Dropped');
  await expect(detail('Carried shield')).toHaveText('None');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(weapon).toHaveText(equippedBefore!);
  const item = ground.getByRole('listitem');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('Dropped at tick 9');
  const shieldId = await item.getAttribute('data-ground-shield-id');
  if (!shieldId) throw new Error('Dropped shield has no persistent ID.');
  await expect
    .poll(() => groundBoard(page, shieldId), ready)
    .toEqual({ enabled: true, pickable: false });
  await expect.poll(shieldMeshes, ready).toEqual([]);

  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low', ready);
  await expect.poll(shieldMeshes, ready).toEqual([]);
  await expect(item).toHaveAttribute('data-ground-shield-id', shieldId);
  await expect
    .poll(() => groundBoard(page, shieldId), ready)
    .toEqual({ enabled: true, pickable: false });

  await page.reload();
  await expect(detail('Carried shield')).toHaveText('Norse round shield', ready);
  await expect(ground).toHaveCount(0);
  await expect.poll(() => groundBoard(page, shieldId), ready).toBeNull();
});

for (const [mode, impact] of [
  ['centered', 'shield block'],
  ['healthy', 'hit · left arm'],
  ['legacy', 'hit · left arm'],
] as const) {
  test(`${mode} comparison retains its observed shield after the first strike`, async ({
    page,
  }) => {
    await page.goto(`/?mode=command&arena=shield-drop&grip=${mode}&renderer=webgl`);
    const { ground, detail } = comparison(page);
    await expect(detail('Carried shield')).toHaveText('Norse round shield', ready);
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(detail('First contact')).toHaveText(`Tick 9 · ${impact}`, ready);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(detail('Carried shield')).toHaveText('Norse round shield');
    await expect(ground).toHaveCount(0);
  });
}
