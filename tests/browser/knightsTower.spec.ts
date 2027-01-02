import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test, type Page } from './battlefieldTest.js';
import { clickMapPoint, detail } from './bridgeMap.js';

const ready = { timeout: 45_000 };

async function openTower(page: Page) {
  await page.goto('/?mode=command&arena=knights-tower&renderer=webgl');
  await expect(page.getByText('Knight’s Tower · Fortified courtyard')).toBeVisible(ready);
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-deck-archer', ready);
  await expect(page.locator('[data-walkable-platforms]')).toHaveAttribute(
    'data-walkable-stairs',
    '1',
    ready,
  );
}

async function issueMove(page: Page, level: 'ground' | 'raised-platform', x: string, z: string) {
  await page.getByLabel('Destination level').selectOption(level);
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Preview route', exact: true }).click();
  const preview = page.locator('.command-preview__route-status');
  await expect(preview).toHaveAttribute('data-destination-surface', level);
  await expect(preview).toHaveAttribute('data-destination-y', level === 'ground' ? '0' : '3');
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  await rail.getByRole('button', { name: 'Issue move', exact: true }).click();
}

test('brings the same company through the Knight’s Tower gate, room and fighting deck with ordinary Move', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installBattleClockCheckpoint(page);
  await openTower(page);
  const guidance = page.getByRole('region', { name: 'Knight’s Tower route' });
  await expect(guidance.getByRole('listitem')).toHaveCount(3);
  await expect(guidance).toContainText('Tower room · Ground · X 0.00, Z 0.60 m');
  await expect(guidance).toContainText('Fighting deck · Raised platform · X -0.75, Z 0.00 m');
  for (const name of [
    'Move into the courtyard',
    'Enter the tower room',
    'Climb to the fighting deck',
  ]) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-overlook.png') });
  const position = detail(page, 'Group position');
  const movement = detail(page, 'Movement');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await issueMove(page, 'ground', '0', '7');
  await advanceBattleToTick(page, 183, '4×');
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m');
  await expect(movement).toHaveText('arrived');

  await issueMove(page, 'ground', '0', '0.6');
  await advanceBattleToTick(page, 308, '4×');
  await expect(position).toHaveText('X 0.00, Z 0.60 m · Y 0.00 m');
  await expect(movement).toHaveText('arrived');

  await issueMove(page, 'raised-platform', '-0.75', '0');
  await advanceBattleToTick(page, 1_604, '4×');
  await expect(position).toHaveText('X -0.75, Z 0.00 m · Y 3.00 m');
  await expect(detail(page, 'Current level')).toHaveText('Raised platform');
  await expect(movement).toHaveText('arrived');
  await expect(detail(page, 'Members')).toHaveText('2');
  await page.getByLabel('Inspect warrior').selectOption('reed-deck-archer');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(page.locator('output[data-entity-id="reed-deck-archer"]')).toHaveAttribute(
    'data-warrior-detail',
    'high',
    ready,
  );
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-deck.png') });

  await issueMove(page, 'ground', '0', '7');
  await advanceBattleToTick(page, 2_873, '4×');
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m');
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await expect(movement).toHaveText('arrived');
  await expect(detail(page, 'Members')).toHaveText('2');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('a primary battlefield click on the west deck issues an ordinary Move at Y 3', async ({
  page,
}) => {
  await openTower(page);
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  const platform = page.locator('[data-raised-x-ratio]');
  await expect(platform).toHaveAttribute('data-raised-x-ratio', /^0\.[45]/);
  const centerX = Number(await platform.getAttribute('data-raised-x-ratio'));
  const centerY = Number(await platform.getAttribute('data-raised-y-ratio'));
  expect(centerX).toBeCloseTo(0.5);
  expect(centerY).toBeGreaterThan(0.35);
  expect(centerY).toBeLessThan(0.55);
  // In Overlook, world west is right of the projected deck center.
  await clickMapPoint(page, [centerX + 0.02, centerY]);
  await expect(page.getByLabel('Destination level')).toHaveValue('raised-platform');
  const x = Number(await page.getByLabel('Destination X').inputValue());
  expect(x).toBeGreaterThan(-2);
  expect(x).toBeLessThan(-0.75);
  const marker = page.locator('.shieldwall-battlefield__destination');
  await expect(marker).toHaveAttribute('data-surface-id', 'raised-platform');
  await expect(marker).toHaveAttribute('data-y', '3');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await expect(lifecycle.getByRole('listitem')).toContainText('on Raised platform');
});

test(
  'renders the Knight’s Tower gate, storehouse and well',
  { tag: '@dev-scene' },
  async ({ page }) => {
    await openTower(page);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const source = performance
              .getEntriesByType('resource')
              .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
            if (!source) return null;
            const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
            const meshes = EngineStore.LastCreatedScene?.meshes.filter((mesh) => mesh.isEnabled());
            if (!meshes) return null;
            return {
              gate: meshes.filter(({ name }) => name.startsWith('obstacle-knights-tower-pier-'))
                .length,
              storehouse: meshes.some(({ name }) => name === 'knights-tower-storehouse'),
              well: meshes.some(({ name }) => name === 'stone-well-knights-tower-well'),
            };
          }),
        ready,
      )
      .toEqual({ gate: 2, storehouse: true, well: true });
  },
);
