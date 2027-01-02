import { expect, test, type Page } from './battlefieldTest.js';

test('shares Attack between infantry and a mounted rider through either input', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  const battlefield = page.getByLabel('Tactical battlefield', { exact: true });
  const group = page.getByLabel('Selected group');
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const attack = commands.getByRole('button', { name: 'Attack', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  await group.selectOption('reed-rider');
  await commands.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  async function point(projection: ReturnType<Page['locator']>, x: string, y: string) {
    await battlefield.scrollIntoViewIfNeeded();
    const bounds = await battlefield.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    await expect(projection).toHaveAttribute(x, /\d/);
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute(x)),
      y: bounds.y + bounds.height * Number(await projection.getAttribute(y)),
    };
  }

  async function warriorPoint(groupId: string, warriorId: string) {
    const projection = page.locator('[data-camera-z]');
    await group.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', warriorId);
    return point(projection, 'data-x-ratio', 'data-y-ratio');
  }

  const rider = await warriorPoint('reed-rider', 'reed-rider-1');
  const infantry = await warriorPoint('reed-line-1', 'reed-line-1');
  await battlefield.press('Escape');
  await expect(group).toHaveValue('');
  await page.mouse.move(Math.min(rider.x, infantry.x) - 12, Math.min(rider.y, infantry.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(rider.x, infantry.x) + 12, Math.max(rider.y, infantry.y) + 12, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText(/^[2-5] groups selected$/)).toBeVisible();
  await expect(attack).toBeEnabled();
  await expect(commands.getByRole('button', { name: 'Charge', exact: true })).toHaveCount(0);

  const enemy = page.locator('[data-enemy-entity-id]');
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', /^hill-/);
  const targetId = await enemy.getAttribute('data-enemy-entity-id');
  const target = await point(enemy, 'data-enemy-x-ratio', 'data-enemy-y-ratio');
  const riderAttacks = orders.filter({ hasText: `Attack ${targetId} · reed-rider` });
  const infantryAttacks = orders.filter({
    hasText: `Queue attack on ${targetId} · reed-line-1`,
  });
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.click(target.x, target.y);
  await page.clock.fastForward(350);
  await expect(riderAttacks.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(infantryAttacks.getByText('accepted', { exact: true })).toHaveCount(1);

  await attack.click();
  await expect(attack).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(target.x, target.y);
  await expect(riderAttacks).toHaveCount(2);
  await expect(riderAttacks.first().getByText('accepted', { exact: true })).toBeVisible();
  await expect(riderAttacks.last()).toContainText('superseded');
  await expect(infantryAttacks.getByText('accepted', { exact: true })).toHaveCount(2);
  await page.clock.fastForward(350);
  await page.mouse.dblclick(target.x, target.y);
  await page.clock.fastForward(350);
  await expect(riderAttacks).toHaveCount(2);
  await expect(infantryAttacks).toHaveCount(2);
  await expect(lifecycle.getByText(/Charge hill-/)).toHaveCount(0);

  await page.clock.resume();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(riderAttacks.first().getByText('executed', { exact: true })).toBeVisible();
  await expect(infantryAttacks.getByText('executed', { exact: true })).toHaveCount(2);
});
