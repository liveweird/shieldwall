import { expect, test } from './battlefieldTest.js';

const arena = '/?mode=command&arena=combined-skirmish&size=24&renderer=webgl';
const ready = { timeout: 45_000 };

test('shares engagement modes between Combined infantry and archers while preserving Move', async ({
  page,
}) => {
  await page.goto(arena);
  const group = page.getByLabel('Selected group');
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const projection = page.locator('[data-camera-z]');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  await group.selectOption('reed-line-1');
  await expect(mode).toHaveValue('default');
  await page.getByLabel('Destination X').fill('5');
  await page.getByLabel('Destination Z').fill('20');
  await page.getByRole('button', { name: 'Issue move', exact: true }).click();
  const move = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Move to X 5, Z 20 · reed-line-1' });
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();
  await mode.selectOption('engage-when-attacked');
  await expect(mode).toHaveValue('engage-when-attacked');

  async function pointFor(groupId: string) {
    await group.selectOption(groupId);
    await expect(projection).toHaveAttribute('data-entity-id', groupId);
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('The tactical battlefield has no bounds.');
    return {
      x: bounds.x + bounds.width * Number(await projection.getAttribute('data-x-ratio')),
      y: bounds.y + bounds.height * Number(await projection.getAttribute('data-y-ratio')),
    };
  }

  const line = await pointFor('reed-line-1');
  const bow = await pointFor('reed-bow-1');
  await expect(mode).toHaveValue('default');
  await canvas.press('Escape');
  await expect(group).toHaveValue('');
  await page.mouse.move(Math.min(line.x, bow.x) - 12, Math.min(line.y, bow.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(line.x, bow.x) + 12, Math.max(line.y, bow.y) + 12, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText('2 groups selected', { exact: true })).toBeVisible();
  await expect(mode).toHaveValue('mixed');
  await mode.selectOption('preserve-formation');
  await expect(mode).toHaveValue('preserve-formation');
  const changes = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Set engagement mode to Preserve formation' });
  await expect(changes.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(move.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(move.getByText('executed', { exact: true })).toBeVisible(ready);
  await expect(changes.getByText('executed', { exact: true })).toHaveCount(2);
  await group.selectOption('reed-bow-1');
  await expect(mode).toHaveValue('preserve-formation');
  await group.selectOption('reed-line-1');
  await expect(mode).toHaveValue('preserve-formation');
});

test('retains the rider’s on-foot engagement mode across mounting and dismounting', async ({
  page,
}) => {
  await page.goto(arena);
  const group = page.getByLabel('Selected group');
  const mode = page.getByRole('combobox', { name: 'Engagement mode', exact: true });
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const mountPhase = page.locator('[data-mount-phase]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(page.getByRole('button', { name: 'Overlook', exact: true })).toBeEnabled(ready);
  await group.selectOption('reed-rider');
  await expect(mode).toHaveValue('default');
  await mode.selectOption('preserve-formation');
  await expect(mode).toHaveValue('preserve-formation');

  await commands.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await expect(mode).toBeDisabled();
  await expect(mode).toHaveAccessibleDescription(
    'Wait for mounting, dismounting, or harnessing to finish.',
  );
  await play.click();
  const modeOrder = lifecycle
    .getByRole('listitem')
    .filter({ hasText: 'Set engagement mode to Preserve formation · reed-rider' });
  await expect(modeOrder.getByText('executed', { exact: true })).toBeVisible(ready);
  await expect(mountPhase).toHaveAttribute('data-mount-phase', 'mounted', ready);
  await expect(mode).toHaveCount(0);
  await pause.click();

  await commands.getByRole('button', { name: 'Dismount', exact: true }).click();
  await play.click();
  await expect(mode).toBeEnabled(ready);
  await expect(mode).toHaveValue('preserve-formation');
  await pause.click();
});
