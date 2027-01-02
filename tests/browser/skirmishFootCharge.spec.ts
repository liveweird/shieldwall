import { expect, test } from './battlefieldTest.js';

test('charges a visible enemy in the standard 12v12 skirmish', async ({ page }) => {
  await page.goto('/?mode=command&arena=skirmish&size=12&renderer=webgl');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled({ timeout: 45_000 });
  await overlook.click();
  await page.getByLabel('Selected group').selectOption('reed-wall');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const charge = page
    .getByRole('group', { name: 'Battlefield commands' })
    .getByRole('button', { name: 'Charge', exact: true });
  await expect(charge).toBeEnabled();
  await charge.click();
  await expect(charge).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Confirm charge destination' })).toHaveCount(0);
  await charge.click();
  await expect(charge).toHaveAttribute('aria-pressed', 'false');
  await canvas.scrollIntoViewIfNeeded();
  const enemy = page.locator('[data-enemy-entity-id]');
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', /^hill-/);
  const enemyId = await enemy.getAttribute('data-enemy-entity-id');
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  const target = {
    x: bounds.x + bounds.width * Number(await enemy.getAttribute('data-enemy-x-ratio')),
    y: bounds.y + bounds.height * Number(await enemy.getAttribute('data-enemy-y-ratio')),
  };
  await page.mouse.move(target.x, target.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'attack');
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.dblclick(target.x, target.y);
  await page.clock.fastForward(350);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle).toContainText(`Charge ${enemyId}`);
  await expect(lifecycle).toContainText('reed-wall');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Battle tick', { exact: true }).locator('..')).toHaveText(
    /Battle tick\s*0/,
  );
  await page.clock.resume();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(1);
});
