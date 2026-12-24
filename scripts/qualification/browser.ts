import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const baseURL = process.env.SHIELDWALL_QUALIFICATION_BASE_URL ?? 'http://127.0.0.1:8080';
const setupPath = fileURLToPath(
  new URL('../../docs/development/benchmarks/m4-full-field-setup.json', import.meta.url),
);
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

function timings(samples: readonly number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1];
  return {
    frames: sorted.length,
    framesPerSecond: (1000 * samples.length) / samples.reduce((total, ms) => total + ms, 0),
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    over33Ms: samples.filter((ms) => ms > 1000 / 30).length,
  };
}

const context = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
context.setDefaultTimeout(20_000);
context.setDefaultNavigationTimeout(30_000);
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const errors: string[] = [];
page.on('pageerror', (error) => errors.push(error.message));
const byName = (name: string) => page.getByRole('button', { name, exact: true });
const metric = (name: string) =>
  page.getByText(name, { exact: true }).locator('..').locator('strong');
const canvas = page.getByLabel('Tactical battlefield', { exact: true });
const scene = page.locator('[data-fallen-warriors]');
const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
const opening = [
  ['reed-spearmen', 'Engage nearby'],
  ['reed-axemen', 'Engage nearby'],
  ['reed-bowmen', 'Shoot visible targets'],
] as const;
const finished = async () => (await metric('Clock status').textContent()) === 'Finished';

async function submitOpening() {
  for (const [group, order] of opening) {
    await page.getByLabel('Selected group').selectOption(group);
    await byName(order).click();
  }
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(opening.length);
}

async function confirmOpeningExecuted() {
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(opening.length);
}

async function heap() {
  await cdp.send('HeapProfiler.collectGarbage');
  return cdp.send('Runtime.getHeapUsage');
}

async function sample(label: string, rate: 0 | 1 | 2 | 4, duringSample?: () => Promise<void>) {
  process.stderr.write(`Measuring ${label} at ${rate}×\n`);
  await canvas.scrollIntoViewIfNeeded();
  await expect(metric('Requested rate')).toHaveText(`${rate}×`);
  await page.waitForTimeout(1000);
  const record = page.evaluate(async (durationMs) => {
    const tickIndicator = [...document.querySelectorAll('[aria-label="Battle clock"] span')]
      .find((label) => label.textContent === 'Battle tick')
      ?.parentElement?.querySelector('strong');
    if (!tickIndicator) throw new Error('Battle clock has no tick indicator.');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Playwright transfers this closure to the page. Keep callbacks independent of tsx's runtime.
      return await Promise.race([
        (async () => {
          const intervals: number[] = [];
          const start = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
          const startTick = Number(tickIndicator.textContent);
          let previous = start;
          while (previous - start < durationMs) {
            const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
            intervals.push(now - previous);
            previous = now;
          }
          return {
            intervals,
            startTick,
            endTick: Number(tickIndicator.textContent),
            wallMs: previous - start,
          };
        })(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Browser frames stopped during sampling.')),
            durationMs + 10_000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }, 4500);
  const [{ intervals, startTick, endTick, wallMs }] = await Promise.all([record, duringSample?.()]);
  const truncated = await finished();
  return {
    label,
    requestedRate: rate,
    startTick,
    endTick,
    truncated,
    achievedRate: truncated ? null : ((endTick - startTick) * 1000) / (30 * wallMs),
    frameTiming: truncated ? null : timings(intervals),
    visibleEnemies: Number(await metric('Visible enemies').textContent()),
    highDetailWarriors: Number(await scene.getAttribute('data-high-detail-warriors')),
    lowDetailWarriors: Number(await scene.getAttribute('data-low-detail-warriors')),
    workerClock: await metric('Worker load').textContent(),
  };
}

async function measureSweep() {
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  assert(bounds, 'Tactical canvas has no on-screen bounds.');
  return sample('paused camera sweep', 0, async () => {
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    for (const delta of [-560, 480, -420, 400, -460, 440]) {
      await page.mouse.wheel(0, delta);
      await page.waitForTimeout(650);
    }
  });
}

const measurements: Awaited<ReturnType<typeof sample>>[] = [];
let details: Record<string, unknown> = {};
let failure: string | undefined;
const elapsedStart = performance.now();
try {
  process.stderr.write('Loading the full-strength scenario in the production preview\n');
  await page.goto('/?mode=setup&renderer=webgl');
  await page.getByLabel('Import setup JSON').setInputFiles(setupPath);
  await expect(page.getByText('Loaded Meadow at full strength.', { exact: true })).toBeVisible();
  const startLoading = performance.now();
  await byName('Play battle').click();
  await page.waitForURL(/arena=custom&renderer=webgl/);
  await expect(scene).toHaveAttribute('data-low-detail-warriors', /^[1-2]\d{2}$/, {
    timeout: 90_000,
  });
  const loadMs = performance.now() - startLoading;
  const graphics = await canvas.evaluate((element: HTMLCanvasElement) => {
    const gl = element.getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      canvas: { width: element.width, height: element.height },
      renderer: gl?.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as
        string | undefined,
      userAgent: navigator.userAgent,
    };
  });
  const startHeap = await heap();
  details = { graphics, loadMs, loadHeap: startHeap };

  await submitOpening();
  await page.getByLabel('Selected group').selectOption('reed-spearmen');
  await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-5');
  await byName('Overlook').click();
  await byName('1×').click();
  await confirmOpeningExecuted();
  details.openingOrders = opening.length;
  measurements.push(await sample('whole field', 1));
  await expect(page.getByRole('list', { name: 'Recent melee impacts' })).toBeVisible({
    timeout: 90_000,
  });
  await byName('Close inspection').click();
  await expect(page.locator('[data-warrior-detail]')).toHaveAttribute(
    'data-warrior-detail',
    'high',
    {
      timeout: 30_000,
    },
  );
  measurements.push(await sample('close combat', 1));
  if (!(await finished())) {
    await byName('Overlook').click();
    await byName('2×').click();
    measurements.push(await sample('accelerated field', 2));
  }
  if (!(await finished())) {
    await byName('4×').click();
    measurements.push(await sample('maximum requested rate', 4));
  }
  if (!(await finished())) {
    await byName('Pause').click();
    const sweep = await measureSweep();
    assert.equal(sweep.startTick, sweep.endTick, 'Camera movement advanced a paused battle.');
    measurements.push(sweep);
    await byName('4×').click();
  }
  process.stderr.write('Waiting for the battle outcome\n');
  await expect(metric('Clock status')).toHaveText('Finished', { timeout: 240_000 });
  const finalTick = Number(await metric('Battle tick').textContent());
  const outcome = await page.getByRole('region', { name: 'Battle objective' }).innerText();
  const finishHeap = await heap();
  details = { ...details, finalTick, outcome: outcome.trim().split('\n').slice(0, 2), finishHeap };
  const restart = page.getByRole('link', { name: 'Restart scenario' });
  const restartHeap = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    process.stderr.write(`Checking restart ${attempt + 1} of 3\n`);
    await restart.click();
    await expect(metric('Battle tick')).toHaveText('0');
    await expect(metric('Requested rate')).toHaveText('0×');
    await expect(scene).toHaveAttribute('data-low-detail-warriors', /^[1-2]\d{2}$/, {
      timeout: 90_000,
    });
    restartHeap.push(await heap());
  }
  details.restartHeap = restartHeap;
  await submitOpening();
  await byName('1×').click();
  await confirmOpeningExecuted();
  details.restartedOpeningOrders = opening.length;
  await byName('Pause').click();
  await expect(metric('Requested rate')).toHaveText('0×');
  assert.deepEqual(errors, [], 'Browser emitted uncaught errors.');
  assert(
    measurements.length === 5 && measurements.every(({ truncated }) => !truncated),
    'Battle ended before all five measurement windows completed.',
  );
} catch (error) {
  failure = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  process.stdout.write(
    `${JSON.stringify(
      {
        browser: browser.version(),
        viewport: page.viewportSize(),
        status: failure === undefined ? 'complete' : 'incomplete',
        failure,
        fullRunMs: performance.now() - elapsedStart,
        ...details,
        measurements,
        errors,
      },
      null,
      2,
    )}\n`,
  );
  await browser.close();
}
