import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

async function targetPoint(page: Page) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const enemy = page.locator('[data-enemy-entity-id]');
  await expect(enemy).toHaveAttribute('data-enemy-entity-id', 'hill-foot-1');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  return {
    x: bounds.x + bounds.width * Number(await enemy.getAttribute('data-enemy-x-ratio')),
    y: bounds.y + bounds.height * Number(await enemy.getAttribute('data-enemy-y-ratio')),
  };
}

test('dispatches mounted Attack from the field and the rail and keeps double-click Charge', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=mounted-charge&charge-layout=open&renderer=webgl');
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const mount = commands.getByRole('button', { name: 'Mount horse', exact: true });
  await expect(mount).toBeEnabled(ready);
  await mount.click();
  const attack = commands.getByRole('button', { name: 'Attack', exact: true });
  await expect(attack).toBeDisabled();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(page.locator('[data-mount-phase]')).toHaveAttribute('data-mount-phase', 'mounted');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(attack).toBeEnabled();

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const orders = lifecycle.getByRole('listitem');
  const attacks = orders.filter({ hasText: /Attack hill-foot-1.*reed-rider/ });
  const target = await targetPoint(page);
  const fakeNow = new Date('2027-01-02T00:00:00Z');
  await page.clock.install({ time: fakeNow });
  await page.clock.pauseAt(new Date(fakeNow.getTime() + 10_000));
  await page.mouse.click(target.x, target.y);
  await page.clock.fastForward(350);
  await expect(attacks).toHaveCount(1);
  await expect(attacks.first().getByText('accepted', { exact: true })).toBeVisible();
  await page.clock.resume();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(attacks.first().getByText('executed', { exact: true })).toBeVisible();
  const intent = page.getByText('Active intent', { exact: true }).locator('..');
  await expect(intent).toContainText('Attack hill-foot-1');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await attack.click();
  await expect(attack).toHaveAttribute('aria-pressed', 'true');
  const updatedTarget = await targetPoint(page);
  await page.mouse.dblclick(updatedTarget.x, updatedTarget.y);
  await expect(attacks).toHaveCount(2);
  await expect(attack).toHaveAttribute('aria-pressed', 'false');
  await expect(lifecycle.getByText(/Queue attack on/)).toHaveCount(0);

  await page.mouse.dblclick(updatedTarget.x, updatedTarget.y);
  const charge = orders.filter({ hasText: /Charge hill-foot-1.*reed-rider/ });
  await expect(charge.getByText('accepted', { exact: true })).toBeVisible();
  await expect(attacks).toHaveCount(2);
  await expect(orders).toHaveCount(4);
});
