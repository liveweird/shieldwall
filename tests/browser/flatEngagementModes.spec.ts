import { expect, test } from './battlefieldTest.js';

test('preserves a paused 12v12 Skirmish Move while changing engagement mode', async ({ page }) => {
  await page.goto('/?mode=command&arena=skirmish&size=12&renderer=webgl');
  const ready = { timeout: 45_000 };
  const group = page.getByLabel('Selected group');
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const battlefield = page.getByLabel('Tactical battlefield', { exact: true });
  const projection = page.locator('[data-camera-z]');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  await expect(group).toHaveValue('reed-wall', ready);
  await expect(mode).toHaveValue('default');
  await expect(commands.getByRole('button', { name: 'Charge', exact: true })).toBeEnabled();

  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('8');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const move = lifecycle.getByRole('listitem').filter({ hasText: 'Move to X 0, Z 8 · reed-wall' });
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();
  await mode.selectOption('engage-when-attacked');
  await expect(mode).toHaveValue('engage-when-attacked');
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();

  async function warriorPoint(groupId: string, warriorId: string) {
    await group.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    await battlefield.scrollIntoViewIfNeeded();
    const bounds = await battlefield.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }

  const wall = await warriorPoint('reed-wall', 'reed-wall-1');
  const reserve = await warriorPoint('reed-reserve', 'reed-reserve-1');
  await battlefield.press('Escape');
  await expect(group).toHaveValue('');
  await page.mouse.move(Math.min(wall.x, reserve.x) - 16, Math.min(wall.y, reserve.y) - 16);
  await page.mouse.down();
  await page.mouse.move(Math.max(wall.x, reserve.x) + 16, Math.max(wall.y, reserve.y) + 16, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(mode).toHaveValue('mixed');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(move.getByText('executed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await group.selectOption('reed-reserve');
  await expect(mode).toHaveValue('default');
  await group.selectOption('reed-wall');
  await expect(mode).toHaveValue('engage-when-attacked');
  await expect(page.getByRole('combobox', { name: 'Engagement stance', exact: true })).toHaveCount(
    0,
  );
});
