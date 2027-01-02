import type { TestInfo } from '@playwright/test';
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

const rankRoutes = [
  {
    name: 'takes six warriors up and down the Knight’s Tower stair with four ordinary Moves',
    route: 'clear',
  },
  {
    name: 'stages six warriors on the south deck before descending past the guards',
    route: 'guarded-staged',
  },
  {
    name: 'shows occupied stair staging after a direct descent order in the guarded setup',
    route: 'guarded-direct',
  },
  {
    name: 'reforms on the guarded deck after a blocked descent and returns without restarting',
    route: 'guarded-recovery',
  },
] as const;

async function playTowerRank(
  page: Page,
  testInfo: TestInfo,
  route: (typeof rankRoutes)[number]['route'],
) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installBattleClockCheckpoint(page);
  await openTower(page);
  await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('link', { name: 'Knight’s Tower rank', exact: true }).click();
  await expect(page).toHaveURL(/arena=knights-tower-rank/u);
  const guardSetup = page.getByLabel('Deck guards');
  await expect(guardSetup).toHaveValue('clear');
  if (route !== 'clear') {
    const setup = route === 'guarded-recovery' ? 'recovery' : 'guarded';
    await guardSetup.selectOption(setup);
    await expect(page).toHaveURL(new RegExp(`tower-guards=${setup}`, 'u'));
    await expect(guardSetup).toHaveValue(setup);
  }
  await expect(page.getByText('Knight’s Tower · Six-warrior rank', { exact: true })).toBeVisible(
    ready,
  );
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-deck-archer', ready);
  await expect(detail(page, 'Members')).toHaveText('6');
  await expect(detail(page, 'Preferred formation')).toContainText('2 files');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const currentLevel = detail(page, 'Current level');
  const movement = detail(page, 'Movement');
  const position = detail(page, 'Group position');
  const guidance = page.getByRole('region', { name: 'Knight’s Tower route' });
  if (route === 'guarded-recovery') {
    await expect(guidance).toContainText('Recovery stop · Raised platform · X -1.75, Z -1.50 m');
  } else if (route !== 'clear') {
    await expect(guidance).toContainText(
      'South deck staging · Raised platform · X -0.75, Z -1.50 m',
    );
  }
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-rank-overlook.png') });

  await issueMove(page, 'ground', '0', '7');
  await advanceBattleToTick(page, 182, '4×');
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m');
  await expect(movement).toHaveText('arrived');
  await issueMove(page, 'ground', '0', '0.6');
  await advanceBattleToTick(page, 307, '4×');
  await expect(position).toHaveText('X 0.00, Z 0.60 m · Y 0.00 m');
  await expect(movement).toHaveText('arrived');

  await issueMove(page, 'raised-platform', '-0.75', '0');
  for (const tick of [1_400, 2_500, 2_850]) await advanceBattleToTick(page, tick, '4×');
  await expect(currentLevel).toContainText('Stair · 1');
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-rank-ascent.png') });
  for (const tick of [3_850, 4_510]) await advanceBattleToTick(page, tick, '4×');
  await expect(movement).toHaveText('moving');
  await advanceBattleToTick(page, 4_511, '4×');
  await expect(movement).toHaveText('arrived');
  await expect(position).toHaveText(/^X -0\.75, Z -?0\.00 m · Y 3\.00 m$/u);
  await expect(currentLevel).toHaveText('Raised platform');
  await expect(detail(page, 'Members')).toHaveText('6');
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-rank-deck.png') });

  if (route === 'guarded-staged') {
    await issueMove(page, 'raised-platform', '-0.75', '-1.5');
    await advanceBattleToTick(page, 4_539, '4×');
    await expect(movement).toHaveText('moving');
    await advanceBattleToTick(page, 4_540, '4×');
    await expect(movement).toHaveText('arrived');
    await expect(position).toHaveText('X -0.75, Z -1.50 m · Y 3.00 m');
    await canvas.screenshot({
      path: testInfo.outputPath('knights-tower-south-deck-staging.png'),
    });
  }

  await issueMove(page, 'ground', '0', '7');
  if (route === 'guarded-direct' || route === 'guarded-recovery') {
    await advanceBattleToTick(page, 4_791, '4×');
    await expect(movement).toHaveText('moving');
    await advanceBattleToTick(page, 4_792, '4×');
    await expect(movement).toHaveText('blocked · occupied');
    await expect(currentLevel).toHaveText('Raised platform');
    await expect(detail(page, 'Members')).toHaveText('6');
    await canvas.screenshot({ path: testInfo.outputPath('knights-tower-occupied-staging.png') });
    if (route === 'guarded-direct') {
      const restart = page.getByRole('link', { name: 'Restart Knight’s Tower rank', exact: true });
      await expect(guidance).toContainText('Restart Knight’s Tower rank and use the staging stop');
      await restart.click();
      await expect(guardSetup).toHaveValue('guarded');
      await expect(
        page.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
      ).toHaveText('0');
      expect(errors).toEqual([]);
      return;
    }
    const rail = page.getByRole('group', { name: 'Battlefield commands' });
    const move = rail.getByRole('button', { name: 'Issue move', exact: true });
    await page.getByLabel('Destination level').selectOption('raised-platform');
    await page.getByLabel('Destination X').fill('-2.5');
    await page.getByLabel('Destination Z').fill('-1.5');
    await expect(move).toBeDisabled();
    await expect(move).toHaveAccessibleDescription(
      'Choose a recovery stop with room for the whole company.',
    );
    await issueMove(page, 'raised-platform', '-1.75', '-1.5');
    await advanceBattleToTick(page, 5_232, '4×');
    await expect(movement).toHaveText('moving');
    await advanceBattleToTick(page, 5_233, '4×');
    await expect(movement).toHaveText('arrived');
    await expect(position).toHaveText('X -1.75, Z -1.50 m · Y 3.00 m');
    await expect(currentLevel).toHaveText('Raised platform');
    await expect(detail(page, 'Members')).toHaveText('6');
    await canvas.screenshot({ path: testInfo.outputPath('knights-tower-recovered-deck.png') });
    await issueMove(page, 'ground', '0', '7');
    await advanceBattleToTick(page, 5_753, '4×');
    await page.getByLabel('Destination level').selectOption('raised-platform');
    await page.getByLabel('Destination X').fill('-1.75');
    await page.getByLabel('Destination Z').fill('-1.5');
    await expect(move).toBeDisabled();
    await expect(move).toHaveAccessibleDescription(
      'Wait for the company to finish crossing the stair before moving back.',
    );
    const platform = page.locator('[data-raised-x-ratio]');
    const deckPoint = [
      Number(await platform.getAttribute('data-raised-x-ratio')) + 0.02,
      Number(await platform.getAttribute('data-raised-y-ratio')),
    ] as const;
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('Battlefield canvas is unavailable.');
    await canvas.hover({
      position: { x: bounds.width * deckPoint[0], y: bounds.height * deckPoint[1] },
    });
    await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint-unavailable');
    await clickMapPoint(page, deckPoint);
    await expect(move).toHaveAccessibleDescription(
      'Wait for the company to finish crossing the stair before moving back.',
    );
    await advanceBattleToTick(page, 5_754, '4×');
  } else {
    await advanceBattleToTick(page, route === 'clear' ? 5_060 : 5_000, '4×');
  }
  await expect(currentLevel).toContainText('Stair · 1');
  const returnTick = route === 'clear' ? 8_651 : route === 'guarded-recovery' ? 9_394 : 8_593;
  for (const tick of [6_100, 7_200, 8_300, returnTick - 1])
    await advanceBattleToTick(page, tick, '4×');
  await expect(movement).toHaveText('moving');
  await advanceBattleToTick(page, returnTick, '4×');
  await expect(position).toHaveText('X 0.00, Z 7.00 m · Y 0.00 m');
  await expect(currentLevel).toHaveText('Ground');
  await expect(movement).toHaveText('arrived');
  await expect(detail(page, 'Members')).toHaveText('6');
  await expect(detail(page, 'Preferred formation')).toContainText('2 files');
  const inspect = page.getByLabel('Inspect warrior');
  for (const [id, point] of [
    ['reed-deck-archer', 'X 0.45, Z 6.10 m'],
    ['reed-deck-archer-wing', 'X -0.45, Z 6.10 m'],
    ['reed-deck-archer-2', 'X 0.45, Z 7.00 m'],
    ['reed-deck-archer-3', 'X -0.45, Z 7.00 m'],
    ['reed-deck-archer-4', 'X 0.45, Z 7.90 m'],
    ['reed-deck-archer-5', 'X -0.45, Z 7.90 m'],
  ] as const) {
    await inspect.selectOption(id);
    await expect(detail(page, 'Selected warrior')).toHaveText(`${id} · ${point}`);
  }
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByText('executed', { exact: true }),
  ).toHaveCount(route === 'clear' ? 4 : route === 'guarded-recovery' ? 6 : 5);
  await canvas.screenshot({ path: testInfo.outputPath('knights-tower-rank-return.png') });
  expect(errors).toEqual([]);
}

for (const { name, route } of rankRoutes) {
  test(name, async ({ page }, testInfo) => {
    test.setTimeout(360_000);
    await playTowerRank(page, testInfo, route);
  });
}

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
