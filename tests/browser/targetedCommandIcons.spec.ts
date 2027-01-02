import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

async function openTargetArena(page: Page, arena: string, enemyId: string) {
  await page.goto(`/?mode=command&arena=${arena}&renderer=webgl`);
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  await expect(close).toBeEnabled(ready);
  await close.click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const enemy = page.locator('[data-enemy-entity-id]');
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', enemyId);
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  return {
    target: {
      x: bounds.x + bounds.width * Number(await enemy.getAttribute('data-enemy-x-ratio')),
      y: bounds.y + bounds.height * Number(await enemy.getAttribute('data-enemy-y-ratio')),
    },
    ground: { x: bounds.x + bounds.width / 2 - 96, y: bounds.y + bounds.height / 2 + 54 },
  };
}

test('aims Attack, cancels cleanly, and consumes an explicit double-click once', async ({
  page,
}) => {
  const { target, ground } = await openTargetArena(page, 'duel', 'hill-duelist-1');
  const group = page.getByLabel('Selected group');
  const groupId = await group.inputValue();
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const attack = commands.getByRole('button', { name: 'Attack', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  await expect(attack.locator('svg[aria-hidden="true"]')).toBeVisible();

  await attack.click();
  await expect(attack).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.command-preview__field-hints')).toHaveText(
    'Choose a visible enemy to Attack. Esc cancels.',
  );
  await page.keyboard.press('Escape');
  await expect(attack).toHaveAttribute('aria-pressed', 'false');
  await expect(group).toHaveValue(groupId);

  await attack.click();
  await page.mouse.click(ground.x, ground.y);
  await expect(attack).toHaveAttribute('aria-pressed', 'false');
  await expect(orders).toHaveCount(0);
  await page.mouse.click(ground.x, ground.y);
  await expect(lifecycle).toContainText('Queue waypoint');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);

  await attack.click();
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.dblclick(target.x, target.y);
  await expect(lifecycle).toContainText('Queue attack on hill-duelist-1');
  await page.clock.fastForward(350);
  await expect(orders).toHaveCount(2);
  await expect(attack).toHaveAttribute('aria-pressed', 'false');
});

test('accepts a fresh enemy click after an explicit order and a ground waypoint', async ({
  page,
}) => {
  const { target, ground } = await openTargetArena(page, 'duel', 'hill-duelist-1');
  const attack = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Attack', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await attack.click();
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.click(target.x, target.y);
  await page.mouse.click(ground.x, ground.y);
  await expect(lifecycle).toContainText('Queue waypoint');
  await page.mouse.click(target.x, target.y);
  await page.clock.fastForward(350);

  await expect(
    lifecycle.getByRole('listitem').filter({ hasText: 'Queue attack on hill-duelist-1' }),
  ).toHaveCount(2);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3);
});

test('issues Charge on one enemy click after choosing its icon', async ({ page }) => {
  const { target } = await openTargetArena(page, 'infantry-charge', 'hill-charge-warrior');
  const charge = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Charge', exact: true });
  await expect(charge.locator('svg[aria-hidden="true"]')).toBeVisible();
  await charge.click();
  await expect(charge).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(target.x, target.y);
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle).toContainText('Charge hill-charge-warrior');
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
  await expect(charge).toHaveAttribute('aria-pressed', 'false');
});
