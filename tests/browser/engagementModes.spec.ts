import { expect, test } from './battlefieldTest.js';

test('sets a mixed selection to one persistent mode without replacing a paused Move', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=guard-trial&guard-layout=rear-warning&renderer=webgl');
  const ready = { timeout: 45_000 };
  const group = page.getByLabel('Selected group');
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const projection = page.locator('[data-camera-z]');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();

  async function groupPoint(groupId: string, warriorId: string) {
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

  const line = await groupPoint('reed-guard-line', 'reed-guard-left');
  const watch = await groupPoint('reed-guard-watch', 'reed-guard-right');
  await canvas.press('Escape');
  await expect(group).toHaveValue('');
  await page.mouse.move(Math.min(line.x, watch.x) - 16, Math.min(line.y, watch.y) - 16);
  await page.mouse.down();
  await page.mouse.move(Math.max(line.x, watch.x) + 16, Math.max(line.y, watch.y) + 16, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(mode).toHaveValue('mixed');
  await expect(page.getByRole('combobox', { name: 'Engagement stance', exact: true })).toHaveCount(
    0,
  );
  await mode.selectOption('preserve-formation');
  await expect(mode).toHaveValue('preserve-formation');
  const updates = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Set engagement mode to Preserve formation' });
  await expect(updates.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(tick).toHaveText('0');

  await group.selectOption('reed-guard-watch');
  await expect(mode).toHaveValue('preserve-formation');
  await page.getByLabel('Destination X').fill('3');
  await page.getByLabel('Destination Z').fill('4');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const move = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Move to X 3, Z 4 · reed-guard-watch' });
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();
  await mode.selectOption('engage-when-attacked');
  await expect(mode).toHaveValue('engage-when-attacked');
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');

  await play.click();
  await expect(move.getByText('executed', { exact: true })).toBeVisible(ready);
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', ready);
  await pause.click();
  await group.selectOption('reed-guard-line');
  await expect(mode).toHaveValue('preserve-formation');
  await group.selectOption('reed-guard-watch');
  await expect(mode).toHaveValue('engage-when-attacked');
});
