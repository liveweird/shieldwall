import { expect, test } from './battlefieldTest.js';

test('shares Charge and persistent engagement modes in standard 40v40', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=skirmish&size=40&renderer=webgl');
  const ready = { timeout: 45_000 };
  const group = page.getByLabel('Selected group');
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const charge = commands.getByRole('button', { name: 'Charge', exact: true });
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  await expect(page.getByText('Reed versus Hill · 40 versus 40 · CPU opponent')).toBeVisible();

  await group.selectOption('reed-wing');
  await page.getByLabel('Destination X').fill('-13');
  await page.getByLabel('Destination Z').fill('12');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const move = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Move to X -13, Z 12 · reed-wing' });
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();

  await group.selectOption('reed-wall');
  await expect(mode).toHaveValue('default');
  await mode.selectOption('preserve-formation');
  await expect(mode).toHaveValue('preserve-formation');
  await expect(charge).toBeEnabled();
  await charge.click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const enemy = page.locator('[data-enemy-entity-id]');
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', /^hill-/);
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  const targetId = await enemy.getAttribute('data-enemy-entity-id');
  await page.mouse.click(
    bounds.x + bounds.width * Number(await enemy.getAttribute('data-enemy-x-ratio')),
    bounds.y + bounds.height * Number(await enemy.getAttribute('data-enemy-y-ratio')),
  );
  const charged = lifecycle
    .getByRole('listitem')
    .filter({ hasText: `Charge ${targetId} · reed-wall` });
  await expect(charged.getByText('accepted', { exact: true })).toBeVisible();
  await expect(mode).toHaveValue('preserve-formation');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(charged.getByText('executed', { exact: true })).toBeVisible();
  await expect(move.getByText('executed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(mode).toHaveValue('preserve-formation');
});

test('restarts hidden 40v40 with its existing command set', async ({ page }) => {
  await page.goto('/?mode=command&arena=skirmish&size=40&vision=hidden&renderer=webgl');
  const ready = { timeout: 45_000 };
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const restart = page.getByRole('link', { name: 'Restart 40v40', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await expect(mode).toHaveCount(0);
  await expect(restart).toHaveAttribute('href', /vision=hidden/);
  await restart.click();
  await expect(page).toHaveURL(/size=40.*vision=hidden/);
  await expect(overlook).toBeEnabled(ready);
  await expect(mode).toHaveCount(0);
});
