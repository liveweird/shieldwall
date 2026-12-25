import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { parseSandboxConfiguration } from '../../packages/contracts/src/index.js';
import type { RenderQualificationSnapshot } from '../../src/battlefield/renderDiagnostics.js';
import { WorkerMemoryProbe } from './workerMemory.js';

const baseURL = process.env.SHIELDWALL_QUALIFICATION_BASE_URL ?? 'http://127.0.0.1:8080';
const setupPath = fileURLToPath(
  new URL('../../docs/development/benchmarks/m4-full-field-setup.json', import.meta.url),
);
const configuredCase = process.env.SHIELDWALL_QUALIFICATION_CASE?.trim();
const gateWet = configuredCase === 'gate-wet';
const setupName = gateWet ? 'Qualification gate-wet' : 'Meadow at full strength';
const configuredRenderer = process.env.SHIELDWALL_QUALIFICATION_RENDERER?.trim();
const rendererPreference = configuredRenderer === 'auto' ? 'auto' : 'webgl';
const cdpURL = process.env.SHIELDWALL_QUALIFICATION_CDP_URL?.trim();
const cdpPortFile = process.env.SHIELDWALL_QUALIFICATION_CDP_PORT_FILE?.trim();
const browserMode = cdpURL || cdpPortFile ? 'external-cdp' : 'software-swiftshader';
let connectedEndpoint = cdpURL;
const renderDiagnostics = process.env.SHIELDWALL_QUALIFICATION_RENDER_DIAGNOSTICS === '1';
const measureWorkerMemory = process.env.SHIELDWALL_QUALIFICATION_WORKER_MEMORY === '1';
type QualificationWindow = Window & {
  __shieldwallRenderQualification?: {
    reset?: () => void;
    snapshot?: () => RenderQualificationSnapshot;
  };
};
type QualificationBrowser = Awaited<ReturnType<typeof chromium.launch>>;
type QualificationContext = Awaited<ReturnType<QualificationBrowser['newContext']>>;
type QualificationPage = Awaited<ReturnType<QualificationContext['newPage']>>;
type QualificationCdpSession = Awaited<ReturnType<QualificationContext['newCDPSession']>>;
type QualificationLocator = ReturnType<QualificationPage['locator']>;

async function openBrowser(): Promise<QualificationBrowser> {
  assert(!(cdpURL && cdpPortFile), 'Choose one qualification CDP connection setting.');
  let endpoint = cdpURL;
  if (cdpPortFile) {
    const [port, path] = (await readFile(cdpPortFile, 'utf8')).trim().split(/\r?\n/u);
    assert(
      /^\d{1,5}$/u.test(port) &&
        Number(port) > 0 &&
        Number(port) <= 65_535 &&
        /^\/devtools\/browser\/[a-z\d-]+$/iu.test(path ?? ''),
      'The Chrome DevToolsActivePort file is invalid.',
    );
    const host = await lookup('host.docker.internal', { family: 4 });
    endpoint = `ws://${host.address}:${port}${path}`;
  }
  if (!endpoint)
    return chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
  connectedEndpoint = endpoint;
  try {
    return await chromium.connectOverCDP(endpoint, { timeout: 10_000 });
  } catch {
    throw new Error('Could not connect to the configured qualification CDP endpoint.');
  }
}

function safeFailure(error: unknown): string {
  let message = error instanceof Error ? error.message : String(error);
  if (connectedEndpoint)
    message = message.replaceAll(connectedEndpoint, '[configured CDP endpoint]');
  if (cdpPortFile) message = message.replaceAll(cdpPortFile, '[DevToolsActivePort file]');
  return message.replace(/\b(https?|wss?):\/\/[^/\s@]+@/giu, '$1://[redacted]@');
}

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

let browser!: QualificationBrowser;
let context!: QualificationContext;
let page!: QualificationPage;
let cdp!: QualificationCdpSession;
let canvas!: QualificationLocator;
let scene!: QualificationLocator;
let lifecycle!: QualificationLocator;
let browserCreated = false;
let contextCreated = false;
let pageCreated = false;
const errors: string[] = [];
const workerGenerations = new Set<string>();
const workerHeapSamples: {
  phase: 'load' | 'finish' | 'restart';
  generation: number;
  heap: Awaited<ReturnType<WorkerMemoryProbe['sample']>>['heap'];
}[] = [];
let workerProbe: WorkerMemoryProbe | undefined;
let latestWorkerId: string | undefined;
let workerMemoryFailure: string | undefined;
let retiredWorkers = 0;
const byName = (name: string) => page.getByRole('button', { name, exact: true });
const metric = (name: string) =>
  page.getByText(name, { exact: true }).locator('..').locator('strong');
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

async function workerHeap(phase: 'load' | 'finish' | 'restart'): Promise<void> {
  if (!workerProbe || workerMemoryFailure) return;
  try {
    if (phase === 'restart' && latestWorkerId) {
      await workerProbe.waitForRetirement([latestWorkerId]);
    }
    const origin = new URL(baseURL).origin;
    const simulationWorkers = () =>
      page.workers().filter((worker) => {
        const url = new URL(worker.url());
        return (
          url.origin === origin && /\/assets\/simulation\.worker-[\w-]+\.js$/u.test(url.pathname)
        );
      });
    await expect.poll(() => simulationWorkers().length, { timeout: 10_000 }).toBe(1);
    const [worker] = simulationWorkers();
    assert(worker, 'Could not identify the qualification page simulation Worker.');
    const [{ targetInfo }, { frameTree }] = await Promise.all([
      cdp.send('Target.getTargetInfo', undefined, { timeout: 5000 }),
      cdp.send('Page.getFrameTree', undefined, { timeout: 5000 }),
    ]);
    assert(targetInfo.browserContextId, 'The qualification page has no CDP browser context.');
    const sample = await workerProbe.sample({
      expectedScriptURL: worker.url(),
      contextId: targetInfo.browserContextId,
      pageTargetId: targetInfo.targetId,
      pageFrameId: frameTree.frame.id,
    });
    if (phase === 'finish') {
      assert(sample.workerId === latestWorkerId, 'The simulation Worker changed during the match.');
    } else {
      assert(!workerGenerations.has(sample.workerId), 'The restarted match reused its Worker.');
      workerGenerations.add(sample.workerId);
      latestWorkerId = sample.workerId;
    }
    workerHeapSamples.push({ phase, generation: workerGenerations.size, heap: sample.heap });
  } catch (error) {
    workerMemoryFailure = safeFailure(error);
  }
}

async function gpuDeviceEvidence() {
  const session = await browser.newBrowserCDPSession();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const info = await Promise.race([
      session.send('SystemInfo.getInfo'),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('SystemInfo query timed out.')), 5000);
      }),
    ]);
    return { status: 'reported', devices: info.gpu.devices };
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
    await session.detach().catch(() => undefined);
  }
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
          const diagnostics = (window as QualificationWindow).__shieldwallRenderQualification;
          diagnostics?.reset?.();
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
            renderDiagnostics: diagnostics?.snapshot?.(),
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
  const [recorded] = await Promise.all([record, duringSample?.()]);
  const { intervals, startTick, endTick, wallMs } = recorded;
  if (renderDiagnostics) {
    assert(recorded.renderDiagnostics, 'The battle renderer did not expose diagnostic samples.');
    assert(recorded.renderDiagnostics.timings.render.count > 0, 'No battle renders were sampled.');
  }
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
    renderDiagnostics: recorded.renderDiagnostics,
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
function recordFailure(error: unknown) {
  failure ??= safeFailure(error);
  process.exitCode = 1;
}
const elapsedStart = performance.now();
try {
  assert(
    configuredCase === undefined || configuredCase === '' || gateWet,
    'SHIELDWALL_QUALIFICATION_CASE only accepts gate-wet when set.',
  );
  assert(
    configuredRenderer === undefined || configuredRenderer === '' || configuredRenderer === 'auto',
    'SHIELDWALL_QUALIFICATION_RENDERER only accepts auto when set.',
  );
  assert(
    !measureWorkerMemory || cdpPortFile || /^wss?:\/\//u.test(cdpURL ?? ''),
    'Worker memory qualification requires a Chrome port file or WebSocket CDP endpoint.',
  );
  const setupBuffer = await readFile(setupPath);
  const setupFile = {
    name: 'm4-full-field-setup.json',
    mimeType: 'application/json',
    buffer: gateWet
      ? Buffer.from(
          JSON.stringify({
            ...parseSandboxConfiguration(JSON.parse(setupBuffer.toString('utf8'))),
            name: setupName,
            arenaId: 'timber-gate',
            conditions: 'heavy-rain',
          }),
        )
      : setupBuffer,
  };
  browser = await openBrowser();
  browserCreated = true;
  if (measureWorkerMemory) {
    try {
      assert(
        connectedEndpoint && /^wss?:\/\//u.test(connectedEndpoint),
        'Worker memory qualification requires a Chrome port file or WebSocket CDP endpoint.',
      );
      workerProbe = await WorkerMemoryProbe.connect(connectedEndpoint);
    } catch (error) {
      workerMemoryFailure = safeFailure(error);
    }
  }
  context = await browser.newContext({
    baseURL,
    viewport: { width: 1920, height: 1080 },
    ...(gateWet ? { reducedMotion: 'no-preference' as const } : {}),
  });
  contextCreated = true;
  context.setDefaultTimeout(20_000);
  context.setDefaultNavigationTimeout(30_000);
  page = await context.newPage();
  pageCreated = true;
  if (renderDiagnostics) {
    await page.addInitScript(() => {
      (window as QualificationWindow).__shieldwallRenderQualification = {};
    });
  }
  cdp = await context.newCDPSession(page);
  page.on('pageerror', (error) => errors.push(error.message));
  canvas = page.getByLabel('Tactical battlefield', { exact: true });
  scene = page.locator('[data-fallen-warriors]');
  lifecycle = page.getByRole('region', { name: 'Command lifecycle' });

  process.stderr.write('Loading the full-strength scenario in the production preview\n');
  await page.goto(rendererPreference === 'auto' ? '/?mode=setup' : '/?mode=setup&renderer=webgl');
  await page.getByLabel('Import setup JSON').setInputFiles(setupFile);
  await expect(page.getByText(`Loaded ${setupName}.`, { exact: true })).toBeVisible();
  const startLoading = performance.now();
  await byName('Play battle').click();
  const expectedArenaSearch =
    rendererPreference === 'auto'
      ? '?mode=command&arena=custom'
      : '?mode=command&arena=custom&renderer=webgl';
  await page.waitForURL(
    (url) => url.pathname === '/' && url.search === expectedArenaSearch && url.hash === '',
  );
  await expect(scene).toHaveAttribute(
    'data-low-detail-warriors',
    gateWet ? '200' : /^[1-2]\d{2}$/,
    { timeout: 90_000 },
  );
  if (gateWet) await expect(scene).toHaveAttribute('data-rain-streaks', /^[1-9]\d*$/);
  const loadMs = performance.now() - startLoading;
  const graphics = await canvas.evaluate((element: HTMLCanvasElement) => {
    const webGl = element.getContext('webgl2');
    const webGpu = webGl
      ? null
      : (element.getContext as unknown as (contextId: string) => object | null)('webgpu');
    const backend = webGl ? 'WebGL 2' : webGpu ? 'WebGPU' : null;
    if (!backend) throw new Error('Tactical canvas has no active WebGL 2 or WebGPU context.');
    const extension = webGl?.getExtension('WEBGL_debug_renderer_info');
    return {
      backend,
      canvas: { width: element.width, height: element.height },
      webGlRenderer: webGl?.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? webGl.RENDERER) as
        string | undefined,
      userAgent: navigator.userAgent,
    };
  });
  assert(
    rendererPreference !== 'webgl' || graphics.backend === 'WebGL 2',
    'Forced WebGL qualification did not create a WebGL 2 canvas.',
  );
  const startHeap = await heap();
  await workerHeap('load');
  details = {
    graphics,
    gpuDeviceEvidence: graphics.backend === 'WebGPU' ? await gpuDeviceEvidence() : undefined,
    loadMs,
    loadHeap: startHeap,
  };

  if (gateWet) {
    const openingFog = async () => {
      await expect(metric('Battle tick')).toHaveText('0');
      await expect(scene).toHaveAttribute('data-pickable-contacts', '0');
      return {
        tick: Number(await metric('Battle tick').textContent()),
        visibleEnemies: Number(await metric('Visible enemies').textContent()),
        enemyMeshes: Number(await scene.getAttribute('data-enemy-meshes')),
        pickableContacts: Number(await scene.getAttribute('data-pickable-contacts')),
        rainStreaks: Number(await scene.getAttribute('data-rain-streaks')),
      };
    };
    await byName('Overlook').click();
    const overviewFog = await openingFog();
    assert.equal(overviewFog.visibleEnemies, 100);
    assert(overviewFog.enemyMeshes > 0);
    assert(overviewFog.rainStreaks > 0);
    await page.getByLabel('Selected group').selectOption('reed-spearmen');
    await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-5');
    await byName('Close inspection').click();
    await expect(page.locator('[data-warrior-detail]')).toHaveAttribute(
      'data-warrior-detail',
      'high',
    );
    const closeFog = await openingFog();
    assert.equal(closeFog.visibleEnemies, overviewFog.visibleEnemies);
    assert.equal(closeFog.rainStreaks, overviewFog.rainStreaks);
    details.initialFog = { overview: overviewFog, close: closeFog };
  }

  if (renderDiagnostics) {
    await byName('Overlook').click();
    const renderBaseline = await sample('paused overview', 0);
    assert.equal(
      renderBaseline.startTick,
      0,
      'The paused render baseline started after tick zero.',
    );
    assert.equal(renderBaseline.endTick, 0, 'The paused render baseline advanced the battle.');
    details.renderBaseline = renderBaseline;
  }

  await submitOpening();
  await page.getByLabel('Selected group').selectOption('reed-spearmen');
  await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-5');
  await byName('Overlook').click();
  await byName('1×').click();
  await confirmOpeningExecuted();
  details.openingOrders = opening.length;
  measurements.push(await sample('whole field', 1));
  if (!gateWet) {
    await expect(page.getByRole('list', { name: 'Recent melee impacts' })).toBeVisible({
      timeout: 90_000,
    });
  }
  await byName('Close inspection').click();
  await expect(page.locator('[data-warrior-detail]')).toHaveAttribute(
    'data-warrior-detail',
    'high',
    {
      timeout: 30_000,
    },
  );
  measurements.push(await sample(gateWet ? 'close inspection' : 'close combat', 1));
  if (!(await finished())) {
    await byName('Pause').click();
    await byName('Overlook').click();
    const sweep = await measureSweep();
    assert.equal(sweep.startTick, sweep.endTick, 'Camera movement advanced a paused battle.');
    measurements.push(sweep);
    await byName('Overlook').click();
  }
  if (!(await finished())) {
    await byName('2×').click();
    measurements.push(await sample('accelerated field', 2));
  }
  if (!(await finished())) {
    await byName('4×').click();
    measurements.push(await sample('maximum requested rate', 4));
  }
  process.stderr.write('Waiting for the battle outcome\n');
  await expect(metric('Clock status')).toHaveText('Finished', { timeout: 240_000 });
  const finalTick = Number(await metric('Battle tick').textContent());
  const outcome = await page.getByRole('region', { name: 'Battle objective' }).innerText();
  if (gateWet) {
    assert.equal(finalTick, 3600);
    assert.match(outcome, /^Draw/u);
  }
  const finishHeap = await heap();
  await workerHeap('finish');
  details = { ...details, finalTick, outcome: outcome.trim().split('\n').slice(0, 2), finishHeap };
  const restart = page.getByRole('link', { name: 'Restart scenario' });
  const restartHeap = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    process.stderr.write(`Checking restart ${attempt + 1} of 3\n`);
    await restart.click();
    await expect(metric('Battle tick')).toHaveText('0');
    await expect(metric('Requested rate')).toHaveText('0×');
    await expect(scene).toHaveAttribute(
      'data-low-detail-warriors',
      gateWet ? '200' : /^[1-2]\d{2}$/,
      { timeout: 90_000 },
    );
    restartHeap.push(await heap());
    await workerHeap('restart');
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
  recordFailure(error);
} finally {
  const browserVersion = browserCreated ? browser.version() : undefined;
  const viewport = pageCreated ? page.viewportSize() : undefined;
  if (contextCreated) {
    try {
      await context.close();
    } catch (error) {
      recordFailure(error);
    }
  }
  if (workerProbe) {
    try {
      await workerProbe.waitForRetirement([...workerGenerations]);
      retiredWorkers = workerGenerations.size;
    } catch (error) {
      workerMemoryFailure ??= safeFailure(error);
    } finally {
      workerProbe.close();
    }
  }
  if (measureWorkerMemory) {
    const complete = !workerMemoryFailure && workerHeapSamples.length === 5 && retiredWorkers === 4;
    if (!complete) {
      workerMemoryFailure ??= 'Worker memory qualification missed checkpoints.';
      recordFailure(workerMemoryFailure);
    }
    details.workerMemory = {
      status: complete ? 'complete' : 'incomplete',
      failure: workerMemoryFailure,
      retiredWorkers,
      samples: workerHeapSamples,
    };
  }
  if (browserCreated) {
    try {
      await browser.close();
    } catch (error) {
      recordFailure(error);
    }
  }
  process.stdout.write(
    `${JSON.stringify(
      {
        browser: browserVersion,
        browserMode,
        rendererPreference,
        renderDiagnostics: renderDiagnostics || undefined,
        viewport,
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
}
