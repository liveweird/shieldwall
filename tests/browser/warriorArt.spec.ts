import { expect, test, type Page } from '@playwright/test';

async function inspect(page: Page, group: string, warrior: string, weapon: string) {
  await page.getByLabel('Selected group').selectOption(group);
  await page.getByLabel('Inspect warrior').selectOption(warrior);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const projection = page.locator('[data-weapon-kind]');
  await expect(projection).toHaveAttribute('data-entity-id', warrior);
  await expect(projection).toHaveAttribute('data-weapon-kind', weapon);
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(8);
}

async function playUntilArcherState(page: Page, label: string, expected: string) {
  // Pause on the observed phase boundary before the simulation advances again.
  await page.evaluate(
    ({ label, expected }) => {
      const field = [...document.querySelectorAll('dt')].find(
        (item) => item.textContent === label,
      )?.nextElementSibling;
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!field || !pause) throw new Error('Missing archer controls');
      const observer = new MutationObserver(() => {
        if (field.textContent?.trim() !== expected) return;
        observer.disconnect();
        pause.click();
      });
      observer.observe(field, { childList: true, subtree: true, characterData: true });
    },
    { label, expected },
  );
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(page.getByText(label, { exact: true }).locator('..').locator('dd')).toHaveText(
    expected,
  );
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

test('switches Green Axe between inspection and formation details', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Green Axe inspection',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 0, axemen: 1, bowmen: 1, leader: 'hersir' },
          hill: { spearmen: 0, axemen: 2, bowmen: 0, leader: 'none' },
        },
      }),
    );
  });
  let releaseAsset!: () => void;
  const assetGate = new Promise<void>((resolve) => {
    releaseAsset = resolve;
  });
  let requests = 0;
  await page.route('**/assets/green-axe.glb', async (route) => {
    requests++;
    await assetGate;
    await route.continue();
  });
  const inspectWarrior = page.getByLabel('Inspect warrior');
  const close = page.getByRole('button', { name: 'Close inspection' });
  const overlook = page.getByRole('button', { name: 'Overlook' });
  const leader = page.locator('output[data-entity-id="reed-axemen-1"]');
  try {
    await page.goto('/?mode=command&arena=custom&renderer=webgl');
    await inspectWarrior.selectOption('reed-axemen-1', { timeout: 45_000 });
    await overlook.click();
    await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
    await expect(leader).toHaveAttribute('data-warrior-art', 'green-axe');
    expect(requests).toBe(0);

    await close.click();
    await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
    await expect(leader).toHaveAttribute('data-warrior-art', 'green-axe');
    await expect.poll(() => requests).toBe(1);
  } finally {
    releaseAsset();
  }
  await expect(leader).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-axe');
  await expect(leader).toHaveAttribute('data-weapon-kind', 'axe');
  await expect(page.locator('[data-friendly-cloaks]')).toHaveAttribute('data-friendly-cloaks', '1');

  const angle = page.getByLabel('Warrior angle');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  for (const view of ['three-quarter', 'front', 'face', 'back', 'grip']) {
    await angle.selectOption(view);
    await canvas.screenshot({ path: test.info().outputPath(`green-axe-${view}.png`) });
  }
  await overlook.click();
  await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-axe');
  await close.click();
  await expect(leader).toHaveAttribute('data-warrior-detail', 'high');
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-axe');
  expect(requests).toBe(1);
});

test('switches Green Sword between inspection and formation details for a Norse leader', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  let releaseAsset!: () => void;
  const assetGate = new Promise<void>((resolve) => {
    releaseAsset = resolve;
  });
  let requests = 0;
  await page.route('**/assets/green-sword.glb', async (route) => {
    requests++;
    await assetGate;
    await route.continue();
  });
  await page.route('**/assets/green-sword-low.glb', async (route) => {
    await assetGate;
    await route.continue();
  });
  const leader = page.locator('output[data-entity-id="reed-reserve-3"]');
  const close = page.getByRole('button', { name: 'Close inspection' });
  const overlook = page.getByRole('button', { name: 'Overlook' });
  const angle = page.getByLabel('Warrior angle');
  const capture = async (label: string, view?: string) => {
    if (view) await angle.selectOption(view);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    const clip = await page.getByLabel('Tactical battlefield', { exact: true }).boundingBox();
    if (!clip) throw new Error('Missing tactical canvas');
    await page.screenshot({ clip, path: test.info().outputPath(`green-sword-${label}.png`) });
  };
  try {
    await page.goto('/?mode=command&arena=skirmish&renderer=webgl');
    await page.getByLabel('Selected group').selectOption('reed-reserve', { timeout: 45_000 });
    await page.getByLabel('Inspect warrior').selectOption('reed-reserve-3');
    await overlook.click();
    await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
    await expect(leader).toHaveAttribute('data-warrior-art', 'green-pike');
    await expect(leader).toHaveAttribute('data-weapon-kind', 'sword');
    expect(requests).toBe(0);

    await close.click();
    await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
    await expect(leader).toHaveAttribute('data-warrior-art', 'green-pike');
    await expect.poll(() => requests).toBe(1);
  } finally {
    releaseAsset();
  }
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-sword', { timeout: 45_000 });
  await expect(leader).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(leader).toHaveAttribute('data-weapon-kind', 'sword');
  await expect(page.locator('[data-friendly-cloaks]')).toHaveAttribute('data-friendly-cloaks', '2');
  await capture('three-quarter', 'three-quarter');

  await overlook.click();
  await expect(leader).toHaveAttribute('data-warrior-detail', 'low');
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-sword');
  await capture('formation');
  await close.click();
  await expect(leader).toHaveAttribute('data-warrior-detail', 'high');
  await expect(leader).toHaveAttribute('data-warrior-art', 'green-sword');
  expect(requests).toBe(1);
});

test('switches to Green Sword when a spearman draws his spare and retains it after dropping the sword', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?mode=command&arena=weapon-loss&renderer=webgl');
  await inspect(page, 'reed-stance-defender', 'reed-stance-defender-1', 'spear');
  const defender = page.locator('output[data-entity-id="reed-stance-defender-1"]');
  await expect(defender).toHaveAttribute('data-warrior-art', 'green-pike', { timeout: 45_000 });
  const drop = page.getByRole('button', { name: 'Drop weapon' });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const weapons = page.getByRole('list', { name: 'Visible weapons on the ground' });

  await drop.click();
  await play.click();
  await expect(weapons.getByRole('listitem')).toContainText('Norse spear');
  await pause.click();
  await expect(defender).toHaveAttribute('data-weapon-kind', 'sword');
  await expect(defender).toHaveAttribute('data-warrior-art', 'green-sword', { timeout: 45_000 });

  await drop.click();
  await play.click();
  await expect(weapons.getByRole('listitem').filter({ hasText: 'Norse sword' })).toBeVisible();
  await pause.click();
  await expect(defender).toHaveAttribute('data-warrior-detail', 'high');
  await expect(defender).toHaveAttribute('data-warrior-art', 'green-sword');
});

test('keeps Green Bow on the same archer through the bow and sword switch', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Green Bow inspection',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 0, axemen: 0, bowmen: 1, leader: 'hersir' },
          hill: { spearmen: 2, axemen: 0, bowmen: 0, leader: 'none' },
        },
      }),
    );
  });
  let releaseAsset!: () => void;
  const assetGate = new Promise<void>((resolve) => {
    releaseAsset = resolve;
  });
  let requests = 0;
  await page.route('**/assets/green-bow.glb', async (route) => {
    requests++;
    await assetGate;
    await route.continue();
  });
  const close = page.getByRole('button', { name: 'Close inspection' });
  const overlook = page.getByRole('button', { name: 'Overlook' });
  const archer = page.locator('output[data-entity-id="reed-bowmen-1"]');
  try {
    await page.goto('/?mode=command&arena=custom&renderer=webgl');
    await page.getByLabel('Selected group').selectOption('reed-bowmen', { timeout: 45_000 });
    await page.getByLabel('Inspect warrior').selectOption('reed-bowmen-1');
    await overlook.click();
    await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
    await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
    await expect(archer).toHaveAttribute('data-weapon-kind', 'sword');

    await close.click();
    await expect.poll(() => requests).toBe(1);
    await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
    await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
    await expect(archer).toHaveAttribute('data-weapon-kind', 'sword');

    await overlook.click();
    await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
    await page.getByRole('button', { name: 'Shoot visible targets' }).click();
    await playUntilArcherState(page, 'Ranged phase', 'drawing');
    await expect(archer).toHaveAttribute('data-weapon-kind', 'bow');
    await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
    expect(requests).toBe(1);

    await close.click();
    await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
    await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
    await expect.poll(() => requests).toBe(1);
  } finally {
    releaseAsset();
  }
  await expect(archer).toHaveAttribute('data-warrior-detail', 'high', { timeout: 45_000 });
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await expect(page.locator('[data-friendly-cloaks]')).toHaveAttribute('data-friendly-cloaks', '1');
  const angle = page.getByLabel('Warrior angle');
  const clip = await page.getByLabel('Tactical battlefield', { exact: true }).boundingBox();
  if (!clip) throw new Error('Missing tactical canvas');
  const capture = async (view: string, label = view) => {
    await angle.selectOption(view);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    await page.screenshot({ clip, path: test.info().outputPath(`green-bow-${label}.png`) });
  };
  await capture('three-quarter');
  await capture('grip');

  await playUntilArcherState(page, 'Ranged phase', 'aiming');
  await expect(archer).toHaveAttribute('data-pose-clip', 'Bow');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await capture('three-quarter', 'aiming');
  await capture('spear', 'aiming-side');
  await playUntilArcherState(page, 'Ranged phase', 'recovery');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');

  await overlook.click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await close.click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'high');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');

  await page.getByRole('button', { name: 'Engage nearby' }).click();
  await playUntilArcherState(page, 'Weapon mode', 'melee');
  await expect(archer).toHaveAttribute('data-weapon-kind', 'sword');
  await expect(archer).toHaveAttribute('data-warrior-detail', 'high');
  await expect(archer).toHaveAttribute('data-warrior-art', 'green-bow');
  await capture('three-quarter', 'sidearm');
  expect(requests).toBe(1);
});

test.describe(() => {
  // Keep the inspection viewport and lower the software raster cost of all fourteen captures.
  test.use({ deviceScaleFactor: 0.6 });
  test(
    'presents the skinned leader, axe and bow silhouettes at tactical inspection scale',
    captureWarriorSilhouettes,
  );
});

async function captureWarriorSilhouettes({ page }: { page: Page }) {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Warrior kit inspection',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 3, axemen: 3, bowmen: 3, leader: 'hersir' },
          hill: { spearmen: 6, axemen: 2, bowmen: 2, leader: 'retinue-leader' },
        },
      }),
    );
  });
  await page.goto('/?mode=command&arena=custom&renderer=webgl');
  const renderableCloakFigures = page.locator('[data-friendly-cloaks]');
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '1', {
    timeout: 45_000,
  });

  const canvas = page.locator('canvas');
  const angle = page.getByLabel('Warrior angle');
  await inspect(page, 'reed-spearmen', 'reed-spearmen-2', 'spear');
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '1');
  await angle.selectOption('three-quarter');
  await canvas.screenshot({ path: test.info().outputPath('norse-leader.png') });
  await angle.selectOption('face');
  await canvas.screenshot({ path: test.info().outputPath('leader-face.png') });
  await inspect(page, 'reed-axemen', 'reed-axemen-1', 'axe');
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '1');
  await angle.selectOption('three-quarter');
  await canvas.screenshot({ path: test.info().outputPath('norse-axeman.png') });

  await angle.selectOption('face');
  await canvas.screenshot({ path: test.info().outputPath('axe-face.png') });
  await inspect(page, 'reed-bowmen', 'reed-bowmen-1', 'sword');
  await angle.selectOption('face');
  await canvas.screenshot({ path: test.info().outputPath('archer-face.png') });
  await page.getByRole('button', { name: 'Shoot visible targets' }).click();
  // Pause on the observed phase change so the inspection images always show
  // the carry, held draw and follow-through on the same live order.
  for (const phase of ['drawing', 'aiming', 'recovery']) {
    await playUntilArcherState(page, 'Ranged phase', phase);
    if (phase === 'drawing') {
      await expect(page.locator('[data-weapon-kind]')).toHaveAttribute('data-weapon-kind', 'bow');
      await angle.selectOption('three-quarter');
      await canvas.screenshot({ path: test.info().outputPath('archer-line.png') });
      await angle.selectOption('front');
      await canvas.screenshot({ path: test.info().outputPath('norse-bowman.png') });
      await angle.selectOption('spear');
      await canvas.screenshot({ path: test.info().outputPath('archer-carry-side.png') });
      continue;
    }
    await angle.selectOption('three-quarter');
    await canvas.screenshot({ path: test.info().outputPath('archer-' + phase + '.png') });
    await angle.selectOption('spear');
    await canvas.screenshot({ path: test.info().outputPath('archer-' + phase + '-side.png') });
    await angle.selectOption('shield');
    await canvas.screenshot({ path: test.info().outputPath('archer-' + phase + '-left.png') });
  }
  expect(errors).toEqual([]);
}

test('updates the owned cloak when an observed leadership role changes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Cloak role change',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 3, axemen: 3, bowmen: 3, leader: 'hersir' },
          hill: { spearmen: 6, axemen: 2, bowmen: 2, leader: 'retinue-leader' },
        },
      }),
    );
    const leadershipFlag = '__shieldwallTestLeadershipExpertise';
    Reflect.set(window, leadershipFlag, 0);
    const NativeWorker = window.Worker;
    class LeadershipWorker extends NativeWorker {
      constructor(scriptURL: string | URL, options?: WorkerOptions) {
        super(scriptURL, options);
        let leaderEntityId: string | undefined;
        this.addEventListener('message', (event) => {
          const response = event.data as {
            payload?: {
              kind?: string;
              observation?: {
                ownEntities?: Array<{ entityId: string; leadershipExpertise?: number }>;
              };
            };
          };
          const payload = response.payload;
          if (payload?.kind !== 'ready' && payload?.kind !== 'frame') return;
          const entities = payload.observation?.ownEntities;
          if (!entities) return;
          leaderEntityId ??= entities.find(
            (entity) => (entity.leadershipExpertise ?? 0) > 0,
          )?.entityId;
          const leader = entities.find((entity) => entity.entityId === leaderEntityId);
          const expertise = Reflect.get(window, leadershipFlag);
          if (leader && typeof expertise === 'number') leader.leadershipExpertise = expertise;
        });
      }
    }
    Object.defineProperty(window, 'Worker', {
      configurable: true,
      value: LeadershipWorker,
      writable: true,
    });
  });

  await page.goto('/?mode=command&arena=custom&renderer=webgl');
  const renderableCloakFigures = page.locator('[data-friendly-cloaks]');
  await expect
    .poll(async () => {
      const status = await renderableCloakFigures.textContent();
      return Number(status?.match(/Visible warriors: (\d+)/)?.[1] ?? 0);
    })
    .toBeGreaterThan(0);
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '0', {
    timeout: 45_000,
  });
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await page.evaluate(() => Reflect.set(window, '__shieldwallTestLeadershipExpertise', 0.8));
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '1');
  await page.evaluate(() => Reflect.set(window, '__shieldwallTestLeadershipExpertise', 0));
  await expect(renderableCloakFigures).toHaveAttribute('data-friendly-cloaks', '0');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
});
