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

test('presents the skinned leader, axe and bow silhouettes at tactical inspection scale', async ({
  page,
}) => {
  test.setTimeout(120_000);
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
    await page.evaluate((wanted) => {
      const field = [...document.querySelectorAll('dt')].find(
        (item) => item.textContent === 'Ranged phase',
      )?.nextElementSibling;
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!field || !pause) throw new Error('Missing archer controls');
      const observer = new MutationObserver(() => {
        if (field.textContent?.trim() !== wanted) return;
        observer.disconnect();
        pause.click();
      });
      observer.observe(field, { childList: true, subtree: true, characterData: true });
    }, phase);
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await expect(
      page.getByText('Ranged phase', { exact: true }).locator('..').locator('dd'),
    ).toHaveText(phase, { timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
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
});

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
