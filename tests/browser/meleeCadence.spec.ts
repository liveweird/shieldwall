import { expect, test } from '@playwright/test';

test('shows separate Worker strike ticks and the same paused pose in close and tactical views', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const firstWarrior = 'reed-cadence-001';
  // Hold time at the real recovery frame while the browser renders it and sends Pause.
  // The Worker resumes reading wall time when that normal pause request arrives.
  await page.route(
    (url) => url.pathname === '/src/simulation.worker.ts',
    async (route) => {
      const response = await route.fetch();
      const entry = await response.text();
      const clockHook = `
      (() => {
        const wallNow = performance.now.bind(performance);
        let timestamp = wallNow();
        let hold = false;
        performance.now = () => {
          if (!hold) timestamp = wallNow();
          return timestamp;
        };
        const publish = self.postMessage.bind(self);
        self.postMessage = (message, ...options) => {
          const payload = message?.payload;
          if (payload?.kind === 'frame' && payload.clock.requestedRate === 1) {
            const warrior = payload.observation.ownEntities.find(
              ({ entityId }) => entityId === ${JSON.stringify(firstWarrior)},
            );
            const melee = warrior?.meleeState;
            if (melee?.phase === 'recovery' && melee.phaseStartedTick === 15) hold = true;
          }
          publish(message, ...options);
        };
        self.addEventListener('message', ({ data }) => {
          if (data?.payload?.kind === 'set-rate' && data.payload.rate === 0) hold = false;
        });
      })();
    `;
      await route.fulfill({ response, body: clockHook + entry });
    },
  );
  await page.goto('/?mode=command&arena=melee-cadence&renderer=webgl');
  await expect(page.getByText('Melee Timing · Matched shieldwalls')).toBeVisible();

  const control = page.getByRole('combobox', { name: 'Attack timing' });
  await expect(control).toHaveValue('varied');
  const inspect = page.getByLabel('Inspect warrior');
  await inspect.selectOption(firstWarrior, { timeout: 45_000 });
  const metric = (name: string) => page.getByText(name, { exact: true }).locator('..');
  const latestStrike = metric('Latest strike').locator('dd');
  const phase = metric('Combat phase').locator('dd');
  const clock = metric('Battle tick').locator('strong');
  const pose = page.locator('[data-warrior-detail]');
  const close = page.getByRole('button', { name: 'Close inspection' });
  await close.click();
  await expect(pose).toHaveAttribute('data-warrior-detail', 'high');
  await expect(clock).toHaveText('0');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(latestStrike).toContainText('Tick 15');
  await expect(phase).toHaveText('recovery');
  await expect(phase).toHaveAttribute('data-melee-phase-start', '15');
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(phase).toHaveText('recovery');
  const pausedTick = (await clock.textContent())!;
  await expect(pose).toHaveAttribute('data-pose-tick', pausedTick);
  const progress = (await pose.getAttribute('data-pose-progress'))!;
  expect(Number(progress)).toBeGreaterThanOrEqual(0.65);
  await page.screenshot({ path: test.info().outputPath('melee-cadence-close.png') });

  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(pose).toHaveAttribute('data-warrior-detail', 'low');
  await expect(pose).toHaveAttribute('data-pose-tick', pausedTick);
  await expect(pose).toHaveAttribute('data-pose-progress', progress);
  await expect(clock).toHaveText(pausedTick);
  await expect(latestStrike).toContainText('Tick 15');
  await inspect.selectOption('reed-cadence-003');
  await expect(latestStrike).toContainText('Tick 13');
  await expect(phase).toHaveAttribute('data-melee-phase-start', '13');
  await page.screenshot({ path: test.info().outputPath('melee-cadence-tactical.png') });

  await control.selectOption('fixed');
  await expect(page).toHaveURL(/arena=melee-cadence.*cadence=fixed/);
  await expect(control).toHaveValue('fixed');
  await expect(clock).toHaveText('0');
  expect(errors).toEqual([]);
});
