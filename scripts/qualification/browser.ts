import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { TICK_HZ, type FactionObservation } from '../../packages/contracts/src/index.js';
import type { RenderQualificationSnapshot } from '../../src/battlefield/renderDiagnostics.js';
import { browserCommandDeadline } from './browserDeadline.js';
import {
  defaultQualificationFixture,
  qualificationFixtures,
  qualificationOpening,
  qualificationSetup,
  qualificationSetupUrl,
} from './fixtures.js';
import {
  browserProfileFile,
  captureBrowserProfile,
  type BrowserProfileMode,
} from './browserProfiling.js';
import { WorkerMemoryProbe } from './workerMemory.js';

const baseURL = process.env.SHIELDWALL_QUALIFICATION_BASE_URL ?? 'http://127.0.0.1:8080';
const setupPath = fileURLToPath(qualificationSetupUrl);
const configuredCase = process.env.SHIELDWALL_QUALIFICATION_CASE?.trim();
const requestedFixtureId = configuredCase || defaultQualificationFixture.id;
const configuredFixture = qualificationFixtures.find(({ id }) => id === requestedFixtureId);
const fixture = configuredFixture ?? defaultQualificationFixture;
const meadow = fixture.id === 'meadow';
const gateWet = fixture.id === 'gate-wet';
const configuredRenderer = process.env.SHIELDWALL_QUALIFICATION_RENDERER?.trim();
const rendererPreference = configuredRenderer === 'auto' ? 'auto' : 'webgl';
const configuredDistantShadows = process.env.SHIELDWALL_QUALIFICATION_DISTANT_SHADOWS?.trim();
const distantShadowDetail = configuredDistantShadows === 'simpler' ? 'simpler' : 'full';
const cdpURL = process.env.SHIELDWALL_QUALIFICATION_CDP_URL?.trim();
const cdpPortFile = process.env.SHIELDWALL_QUALIFICATION_CDP_PORT_FILE?.trim();
const browserMode = cdpURL || cdpPortFile ? 'external-cdp' : 'software-swiftshader';
let connectedEndpoint = cdpURL;
const configuredProfile = process.env.SHIELDWALL_QUALIFICATION_PROFILE?.trim();
const profileMode: BrowserProfileMode | undefined =
  configuredProfile === 'chrome-trace' || configuredProfile === 'page-cpu'
    ? configuredProfile
    : undefined;
let capturedProfileFile: string | undefined;
const renderDiagnostics = process.env.SHIELDWALL_QUALIFICATION_RENDER_DIAGNOSTICS === '1';
const configuredDeviceScale = process.env.SHIELDWALL_QUALIFICATION_DEVICE_SCALE_FACTOR?.trim();
const deviceScaleFactor = configuredDeviceScale ? Number(configuredDeviceScale) : undefined;
const configuredFullBattleRuns = process.env.SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS?.trim();
const parsedFullBattleRuns = configuredFullBattleRuns ? Number(configuredFullBattleRuns) : 1;
const fullBattleRunsValid =
  configuredFullBattleRuns === undefined ||
  configuredFullBattleRuns === '' ||
  (/^\d+$/u.test(configuredFullBattleRuns) &&
    Number.isSafeInteger(parsedFullBattleRuns) &&
    parsedFullBattleRuns >= 1 &&
    parsedFullBattleRuns <= 50);
const fullBattleRuns = fullBattleRunsValid ? parsedFullBattleRuns : 1;
const soakEnabled = fullBattleRuns > 1;
const measureSoakFrames = process.env.SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING === '1';
const measureWorkerMemory =
  process.env.SHIELDWALL_QUALIFICATION_WORKER_MEMORY === '1' || soakEnabled;
type QualificationWindow = Window & {
  __shieldwallRenderQualification?: {
    reset?: () => void;
    snapshot?: () => RenderQualificationSnapshot;
  };
  __shieldwallSoakFinalObservation?: { tick: number; sha256: string };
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
type WorkerHeapSample = (typeof workerHeapSamples)[number];
type FullBattleRun = {
  run: number;
  start: {
    tick: number;
    elapsedMs: number;
    pageHeap: Awaited<ReturnType<typeof heap>>;
    workerHeap: WorkerHeapSample | null;
  };
  finish?: {
    tick: number;
    elapsedMs: number;
    pageHeap: Awaited<ReturnType<typeof heap>>;
    workerHeap: WorkerHeapSample | null;
    outcome: string[];
    outcomeDetail: string;
    observationSha256: string;
    continuous4x?: Awaited<ReturnType<typeof collectRepeatFrameTiming>>;
  };
  durationMs?: number;
};
const fullBattleSoak: {
  status: 'complete' | 'incomplete';
  expectedRuns: number;
  completedRuns: number;
  runs: FullBattleRun[];
} = {
  status: 'incomplete',
  expectedRuns: fullBattleRuns,
  completedRuns: 0,
  runs: [],
};
let workerProbe: WorkerMemoryProbe | undefined;
let latestWorkerId: string | undefined;
let workerMemoryFailure: string | undefined;
let retiredWorkers = 0;
let teardownTimedOut = false;
const byName = (name: string) => page.getByRole('button', { name, exact: true });
const metric = (name: string) =>
  page.getByText(name, { exact: true }).locator('..').locator('strong');
const openingButtonNames = { engage: 'Engage nearby', shoot: 'Shoot visible targets' };
const expectedDrawReason = {
  'mutual-break': 'Both forces broke',
  'time-limit': 'The battle reached its time limit',
} as const;
const finished = async () => (await metric('Clock status').textContent()) === 'Finished';

async function prepareDistantShadowDetail() {
  await expectDefaultDistantShadowDetail();
  if (distantShadowDetail === 'simpler') {
    const display = page.getByText('Display & sound', { exact: true });
    const settings = display.locator('..');
    const wasOpen = await settings.evaluate((details: HTMLDetailsElement) => details.open);
    if (!wasOpen) await display.click();
    const control = byName('Simpler distant shadows');
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    if (!wasOpen) await display.click();
  }
}

async function expectDefaultDistantShadowDetail() {
  await expect(
    page
      .locator('.shieldwall-battlefield__settings button')
      .filter({ hasText: /^Simpler distant shadows$/u }),
  ).toHaveAttribute('aria-pressed', 'false');
}

async function readBattleOutcome() {
  const text = await page.getByRole('region', { name: 'Battle objective' }).innerText();
  const lines = text.trim().split('\n');
  const [, outcomeDetail = ''] = lines.map((line) => line.trim()).filter(Boolean);
  return { outcome: lines.slice(0, 2), outcomeDetail };
}

async function expectInitialFigures() {
  await expect(metric('Visible enemies')).toHaveText(String(fixture.expectedVisibleEnemies), {
    timeout: 90_000,
  });
  await expect(scene).toHaveAttribute('data-high-detail-warriors', '0', { timeout: 90_000 });
  await expect(scene).toHaveAttribute(
    'data-low-detail-warriors',
    String(100 + fixture.expectedVisibleEnemies),
    { timeout: 90_000 },
  );
}

async function submitOpening() {
  for (const { groupId, order } of qualificationOpening) {
    await page.getByLabel('Selected group').selectOption(groupId);
    await byName(openingButtonNames[order.kind]).click();
  }
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(
    qualificationOpening.length,
  );
}

async function confirmOpeningExecuted() {
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(
    qualificationOpening.length,
  );
}

async function heap() {
  await cdp.send('HeapProfiler.collectGarbage', undefined, { timeout: 10_000 });
  return cdp.send('Runtime.getHeapUsage', undefined, { timeout: 10_000 });
}

async function finalObservationDigest(tick: number): Promise<string> {
  await page.waitForFunction(
    (expected) =>
      (window as QualificationWindow).__shieldwallSoakFinalObservation?.tick === expected,
    tick,
    { timeout: 10_000 },
  );
  const { result } = await cdp.send(
    'Runtime.evaluate',
    { expression: 'globalThis.__shieldwallSoakFinalObservation', returnByValue: true },
    { timeout: 10_000 },
  );
  const checkpoint = result.value as QualificationWindow['__shieldwallSoakFinalObservation'];
  assert(checkpoint?.tick === tick && /^[a-f0-9]{64}$/u.test(checkpoint.sha256));
  return checkpoint.sha256;
}

async function closeWithinDeadline(close: () => Promise<void>, label: string): Promise<void> {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      close(),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => {
          teardownTimedOut = true;
          reject(new Error(`Timed out closing the ${label}.`));
        }, 10_000);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
  }
}

async function workerHeap(
  phase: 'load' | 'finish' | 'restart',
): Promise<WorkerHeapSample | undefined> {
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
    const checkpoint = { phase, generation: workerGenerations.size, heap: sample.heap };
    workerHeapSamples.push(checkpoint);
    return checkpoint;
  } catch (error) {
    workerMemoryFailure = safeFailure(error);
  }
}

async function restartCheckpoint(
  restart: QualificationLocator,
  prepareConfiguredDistantShadows = false,
) {
  await restart.click();
  await expect(metric('Battle tick')).toHaveText('0');
  await expect(metric('Requested rate')).toHaveText('0×');
  await expectInitialFigures();
  if (prepareConfiguredDistantShadows) await prepareDistantShadowDetail();
  else await expectDefaultDistantShadowDetail();
  const pageHeap = await heap();
  const restartedWorkerHeap = await workerHeap('restart');
  return { pageHeap, restartedWorkerHeap };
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
  const sampleOptions = {
    durationMs: 4500,
    markWindow: profileMode === 'chrome-trace' && label === 'maximum requested rate' && rate === 4,
  };
  const record = page.evaluate(async ({ durationMs, markWindow }) => {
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
          if (markWindow) performance.mark('shieldwall-qualification-window-start');
          let previous = start;
          while (previous - start < durationMs) {
            const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
            intervals.push(now - previous);
            previous = now;
          }
          if (markWindow) performance.mark('shieldwall-qualification-window-end');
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
  }, sampleOptions);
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
    achievedRate: truncated ? null : ((endTick - startTick) * 1000) / (TICK_HZ * wallMs),
    frameTiming: truncated ? null : timings(intervals),
    visibleEnemies: Number(await metric('Visible enemies').textContent()),
    highDetailWarriors: Number(await scene.getAttribute('data-high-detail-warriors')),
    lowDetailWarriors: Number(await scene.getAttribute('data-low-detail-warriors')),
    workerClock: await metric('Worker load').textContent(),
    renderDiagnostics: recorded.renderDiagnostics,
  };
}

type RepeatFrameCapture =
  | { intervals: number[]; startTick: number; endTick: number; durationMs: number }
  | { error: string };

const repeatFrameCaptureTimeoutMs = 270_000;

function startRepeatFrameTiming() {
  const recorder = page.evaluateHandle((timeoutMs) => {
    const labels = [...document.querySelectorAll('[aria-label="Battle clock"] span')];
    const clock = {
      value(name: string) {
        return labels
          .find((label) => label.textContent === name)
          ?.parentElement?.querySelector('strong');
      },
    };
    const tick = clock.value('Battle tick');
    const rate = clock.value('Requested rate');
    const status = clock.value('Clock status');
    if (!tick || !rate || !status)
      throw new Error('Missing battle clock indicators for soak timing.');
    if (document.hidden) throw new Error('The battle page is hidden at the start of soak timing.');

    const result = new Promise<RepeatFrameCapture>((resolve) => {
      const intervals: number[] = [];
      let start: { tick: number; timeMs: number } | undefined;
      let previous = 0;
      let pendingFrame: number;
      // Method syntax keeps the callbacks self-contained when Playwright serializes this closure.
      const capture = {
        finish(result: RepeatFrameCapture) {
          clearTimeout(deadline);
          cancelAnimationFrame(pendingFrame);
          document.removeEventListener('visibilitychange', capture.visibilityChanged);
          resolve(result);
        },
        visibilityChanged() {
          if (document.hidden)
            capture.finish({ error: 'The battle page was hidden during soak timing.' });
        },
        frame(now: number) {
          // The terminal observation can reset the requested rate in the same update.
          if (status.textContent === 'Finished') {
            if (!start) {
              capture.finish({ error: 'The battle finished before a 4× frame was observed.' });
              return;
            }
            intervals.push(now - previous);
            capture.finish({
              intervals,
              startTick: start.tick,
              endTick: Number(tick.textContent),
              durationMs: now - start.timeMs,
            });
            return;
          }
          if (rate.textContent === '4×') {
            if (start) intervals.push(now - previous);
            else start = { tick: Number(tick.textContent), timeMs: now };
            previous = now;
          } else if (start) {
            capture.finish({ error: 'The requested rate changed before the battle finished.' });
            return;
          }
          pendingFrame = requestAnimationFrame(capture.frame);
        },
      };
      const deadline = setTimeout(
        () => capture.finish({ error: 'The 4× frame recorder did not observe a finish in time.' }),
        timeoutMs,
      );
      pendingFrame = requestAnimationFrame(capture.frame);
      document.addEventListener('visibilitychange', capture.visibilityChanged);
    });
    return { result };
  }, repeatFrameCaptureTimeoutMs);
  return browserCommandDeadline(recorder, 'arming the 4× frame recorder');
}

async function collectRepeatFrameTiming(
  recorder: Awaited<ReturnType<typeof startRepeatFrameTiming>>,
) {
  const capture = await browserCommandDeadline(
    recorder.evaluate(({ result }) => result),
    'collecting the 4× frame recording',
    repeatFrameCaptureTimeoutMs + 10_000,
  );
  if ('error' in capture) throw new Error(capture.error);
  await browserCommandDeadline(recorder.dispose(), 'releasing the 4× frame recorder');
  const { intervals, startTick, endTick, durationMs } = capture;
  assert(
    Number.isSafeInteger(startTick) && startTick >= 0 && startTick < endTick && durationMs > 0,
    'The 4× frame recording has no valid interval.',
  );
  return {
    startTick,
    endTick,
    durationMs,
    achievedRate: ((endTick - startTick) * 1000) / (TICK_HZ * durationMs),
    frameTiming: timings(intervals),
  };
}

async function runRepeatBattleToFinish() {
  await byName('4×').click();
  await confirmOpeningExecuted();
  await expect(metric('Clock status')).toHaveText('Finished', { timeout: 240_000 });
  return Number(await metric('Battle tick').textContent());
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
    deviceScaleFactor === undefined ||
      (Number.isFinite(deviceScaleFactor) && deviceScaleFactor > 0),
    'SHIELDWALL_QUALIFICATION_DEVICE_SCALE_FACTOR must be a positive number.',
  );
  assert(
    fullBattleRunsValid,
    'SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS must be an integer from 1 to 50.',
  );
  assert(
    configuredFixture,
    `SHIELDWALL_QUALIFICATION_CASE accepts ${qualificationFixtures
      .map(({ id }) => id)
      .join(', ')}.`,
  );
  assert(
    configuredRenderer === undefined || configuredRenderer === '' || configuredRenderer === 'auto',
    'SHIELDWALL_QUALIFICATION_RENDERER only accepts auto when set.',
  );
  assert(
    configuredDistantShadows === undefined ||
      configuredDistantShadows === 'full' ||
      configuredDistantShadows === 'simpler',
    'SHIELDWALL_QUALIFICATION_DISTANT_SHADOWS accepts full or simpler.',
  );
  assert(
    !measureWorkerMemory || cdpPortFile || /^wss?:\/\//u.test(cdpURL ?? ''),
    'Worker memory qualification requires a Chrome port file or WebSocket CDP endpoint.',
  );
  assert(
    configuredProfile === undefined ||
      configuredProfile === '' ||
      configuredProfile === 'chrome-trace' ||
      configuredProfile === 'page-cpu',
    'SHIELDWALL_QUALIFICATION_PROFILE accepts chrome-trace or page-cpu.',
  );
  assert(
    profileMode === undefined || browserMode === 'external-cdp',
    'Qualification profiling requires an external Chrome CDP connection.',
  );
  const setupBuffer = await readFile(setupPath);
  const setup = qualificationSetup(fixture, JSON.parse(setupBuffer.toString('utf8')));
  const setupFile = {
    name: 'm4-full-field-setup.json',
    mimeType: 'application/json',
    buffer: meadow ? setupBuffer : Buffer.from(JSON.stringify(setup)),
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
    if (soakEnabled)
      assert(workerProbe, workerMemoryFailure ?? 'The soak needs the Worker memory connection.');
  }
  context = await browser.newContext({
    baseURL,
    viewport: { width: 1920, height: 1080 },
    ...(deviceScaleFactor === undefined ? {} : { deviceScaleFactor }),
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
  if (soakEnabled) {
    await page.addInitScript(() => {
      const OriginalWorker = window.Worker;
      window.Worker = class extends OriginalWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          if (
            !/\/assets\/simulation\.worker-[\w-]+\.js$/u.test(new URL(url, location.href).pathname)
          )
            return;
          let captured = false;
          this.addEventListener('message', (event) => {
            if (captured || event.data?.payload?.kind !== 'frame') return;
            const observation = event.data.payload.observation as FactionObservation;
            if (!observation.battleOutcome || observation.battleOutcome.status === 'ongoing')
              return;
            captured = true;
            const normalized = JSON.stringify(observation, (key, value: unknown) =>
              key === 'battleId' || key === 'commandId' ? undefined : value,
            );
            void crypto.subtle
              .digest('SHA-256', new TextEncoder().encode(normalized))
              .then((hash) => {
                const sha256 = Array.from(new Uint8Array(hash), (byte) =>
                  byte.toString(16).padStart(2, '0'),
                ).join('');
                (window as QualificationWindow).__shieldwallSoakFinalObservation = {
                  tick: observation.tick,
                  sha256,
                };
              });
          });
        }
      };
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
  await expect(page.getByText(`Loaded ${setup.name}.`, { exact: true })).toBeVisible();
  const startLoading = performance.now();
  await byName('Play battle').click();
  const expectedArenaSearch =
    rendererPreference === 'auto'
      ? '?mode=command&arena=custom'
      : '?mode=command&arena=custom&renderer=webgl';
  await page.waitForURL(
    (url) => url.pathname === '/' && url.search === expectedArenaSearch && url.hash === '',
  );
  await expectInitialFigures();
  await prepareDistantShadowDetail();
  if (gateWet) await expect(scene).toHaveAttribute('data-rain-streaks', /^[1-9]\d*$/);
  const loadMs = performance.now() - startLoading;
  const graphics = await canvas.evaluate((element: HTMLCanvasElement, recordDeviceScale) => {
    const webGl = element.getContext('webgl2');
    const webGpu = webGl
      ? null
      : (element.getContext as unknown as (contextId: string) => object | null)('webgpu');
    const backend = webGl ? 'WebGL 2' : webGpu ? 'WebGPU' : null;
    if (!backend) throw new Error('Tactical canvas has no active WebGL 2 or WebGPU context.');
    const extension = webGl?.getExtension('WEBGL_debug_renderer_info');
    return {
      backend,
      ...(recordDeviceScale ? { devicePixelRatio: window.devicePixelRatio } : {}),
      canvas: { width: element.width, height: element.height },
      webGlRenderer: webGl?.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? webGl.RENDERER) as
        string | undefined,
      userAgent: navigator.userAgent,
    };
  }, deviceScaleFactor !== undefined);
  assert(
    rendererPreference !== 'webgl' || graphics.backend === 'WebGL 2',
    'Forced WebGL qualification did not create a WebGL 2 canvas.',
  );
  const startHeap = await heap();
  const loadWorkerHeap = await workerHeap('load');
  if (soakEnabled) {
    fullBattleSoak.runs.push({
      run: 1,
      start: {
        tick: Number(await metric('Battle tick').textContent()),
        elapsedMs: performance.now() - elapsedStart,
        pageHeap: startHeap,
        workerHeap: loadWorkerHeap ?? null,
      },
    });
    assert(loadWorkerHeap, workerMemoryFailure ?? 'The soak missed the opening Worker heap.');
  }
  details = {
    graphics,
    gpuDeviceEvidence: graphics.backend === 'WebGPU' ? await gpuDeviceEvidence() : undefined,
    loadMs,
    loadHeap: startHeap,
    ...(soakEnabled ? { fullBattleSoak } : {}),
  };

  if (gateWet || fixture.id === 'meadow-fog' || fixture.id === 'ford-night') {
    const openingVisibility = async () => {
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
    const overview = await openingVisibility();
    assert.equal(overview.visibleEnemies, fixture.expectedVisibleEnemies);
    if (fixture.expectedVisibleEnemies === 0) assert.equal(overview.enemyMeshes, 0);
    else assert(overview.enemyMeshes > 0);
    if (gateWet) assert(overview.rainStreaks > 0);
    await page.getByLabel('Selected group').selectOption('reed-spearmen');
    await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-5');
    await byName('Close inspection').click();
    await expect(page.locator('[data-warrior-detail]')).toHaveAttribute(
      'data-warrior-detail',
      'high',
    );
    const close = await openingVisibility();
    assert.equal(close.visibleEnemies, overview.visibleEnemies);
    if (fixture.expectedVisibleEnemies === 0) assert.equal(close.enemyMeshes, 0);
    else assert(close.enemyMeshes > 0);
    if (gateWet) assert.equal(close.rainStreaks, overview.rainStreaks);
    if (gateWet) details.initialFog = { overview, close };
    else details.initialContacts = { overview, close };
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
  details.openingOrders = qualificationOpening.length;
  measurements.push(await sample('whole field', 1));
  if (meadow) {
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
  measurements.push(await sample(meadow ? 'close combat' : 'close inspection', 1));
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
    const capture = () => sample('maximum requested rate', 4);
    if (profileMode) {
      measurements.push(
        await captureBrowserProfile({
          mode: profileMode,
          renderer: rendererPreference,
          pageSession: cdp,
          newBrowserSession: () => browser.newBrowserCDPSession(),
          capture,
        }),
      );
      capturedProfileFile = browserProfileFile(profileMode, rendererPreference);
    } else {
      measurements.push(await capture());
    }
  }
  process.stderr.write('Waiting for the battle outcome\n');
  await expect(metric('Clock status')).toHaveText('Finished', { timeout: 240_000 });
  const finalTick = Number(await metric('Battle tick').textContent());
  const battleResult = await readBattleOutcome();
  assert.equal(finalTick, fixture.expectedFinalTick, `${fixture.id} changed its final tick.`);
  assert.equal(battleResult.outcome[0], 'Draw', `${fixture.id} did not end in a draw.`);
  assert(
    battleResult.outcomeDetail.startsWith(`${expectedDrawReason[fixture.expectedDrawReason]} ·`),
    `${fixture.id} changed its draw reason.`,
  );
  const initialDigest = soakEnabled ? await finalObservationDigest(finalTick) : undefined;
  const finishHeap = await heap();
  const finishWorkerHeap = await workerHeap('finish');
  if (soakEnabled) {
    const firstRun = fullBattleSoak.runs[0];
    assert(firstRun, 'The full-battle soak missed its initial checkpoint.');
    assert(initialDigest, 'The full-battle soak missed the final observation digest.');
    const finishElapsedMs = performance.now() - elapsedStart;
    firstRun.finish = {
      tick: finalTick,
      elapsedMs: finishElapsedMs,
      pageHeap: finishHeap,
      workerHeap: finishWorkerHeap ?? null,
      ...battleResult,
      observationSha256: initialDigest,
    };
    firstRun.durationMs = finishElapsedMs - firstRun.start.elapsedMs;
    assert(finishWorkerHeap, workerMemoryFailure ?? 'The soak missed the final Worker heap.');
    fullBattleSoak.completedRuns = 1;
  }
  details = { ...details, finalTick, ...battleResult, finishHeap };
  const restart = page.getByRole('link', { name: 'Restart scenario' });
  for (let run = 2; run <= fullBattleRuns; run++) {
    process.stderr.write(`Running full-battle soak ${run} of ${fullBattleRuns}\n`);
    const { pageHeap: runStartHeap, restartedWorkerHeap: runStartWorkerHeap } =
      await restartCheckpoint(restart, true);
    const startElapsedMs = performance.now() - elapsedStart;
    const runRecord: FullBattleRun = {
      run,
      start: {
        tick: 0,
        elapsedMs: startElapsedMs,
        pageHeap: runStartHeap,
        workerHeap: runStartWorkerHeap ?? null,
      },
    };
    fullBattleSoak.runs.push(runRecord);
    assert(runStartWorkerHeap, workerMemoryFailure ?? 'The soak missed a restarted Worker heap.');
    await submitOpening();
    const recorder = measureSoakFrames ? await startRepeatFrameTiming() : undefined;
    // On either failure, the existing context teardown cancels the other pending wait.
    const [continuous4x, repeatedTick] = recorder
      ? await Promise.all([collectRepeatFrameTiming(recorder), runRepeatBattleToFinish()])
      : ([undefined, await runRepeatBattleToFinish()] as const);
    if (continuous4x) {
      assert.equal(
        continuous4x.endTick,
        repeatedTick,
        'The 4× frame recording ended at a different battle tick.',
      );
    }
    const repeatedOutcome = await readBattleOutcome();
    const observationSha256 = await finalObservationDigest(repeatedTick);
    const runFinishHeap = await heap();
    const runFinishWorkerHeap = await workerHeap('finish');
    const finishElapsedMs = performance.now() - elapsedStart;
    runRecord.finish = {
      tick: repeatedTick,
      elapsedMs: finishElapsedMs,
      pageHeap: runFinishHeap,
      workerHeap: runFinishWorkerHeap ?? null,
      ...repeatedOutcome,
      observationSha256,
      ...(continuous4x ? { continuous4x } : {}),
    };
    runRecord.durationMs = finishElapsedMs - startElapsedMs;
    assert.equal(repeatedTick, finalTick, `Full-battle soak run ${run} changed the final tick.`);
    assert.deepEqual(
      repeatedOutcome,
      battleResult,
      `Full-battle soak run ${run} changed the outcome.`,
    );
    assert.equal(
      observationSha256,
      initialDigest,
      `Full-battle soak run ${run} changed the final faction observation.`,
    );
    assert(runFinishWorkerHeap, workerMemoryFailure ?? 'The soak missed a finished Worker heap.');
    fullBattleSoak.completedRuns = run;
  }
  const restartHeap: Awaited<ReturnType<typeof heap>>[] = [];
  if (soakEnabled) details.restartHeap = restartHeap;
  for (let attempt = 0; attempt < 3; attempt++) {
    process.stderr.write(`Checking restart ${attempt + 1} of 3\n`);
    const { pageHeap, restartedWorkerHeap } = await restartCheckpoint(restart);
    restartHeap.push(pageHeap);
    if (soakEnabled)
      assert(restartedWorkerHeap, workerMemoryFailure ?? 'The soak missed a final restart heap.');
  }
  details.restartHeap = restartHeap;
  await submitOpening();
  await byName('1×').click();
  await confirmOpeningExecuted();
  details.restartedOpeningOrders = qualificationOpening.length;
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
      await closeWithinDeadline(() => context.close(), 'browser context');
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
    const expectedWorkerGenerations = fullBattleRuns + 3;
    const expectedWorkerSamples = fullBattleRuns * 2 + 3;
    const complete =
      !workerMemoryFailure &&
      workerHeapSamples.length === expectedWorkerSamples &&
      retiredWorkers === expectedWorkerGenerations;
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
      await closeWithinDeadline(() => browser.close(), 'browser connection');
    } catch (error) {
      recordFailure(error);
    }
  }
  if (soakEnabled) {
    fullBattleSoak.status =
      !failure && fullBattleSoak.completedRuns === fullBattleRuns ? 'complete' : 'incomplete';
    details = { ...details, fullBattleSoak };
  }
  process.stdout.write(
    `${JSON.stringify(
      {
        fixtureId: configuredFixture?.id,
        browser: browserVersion,
        browserMode,
        rendererPreference,
        distantShadowDetail,
        renderDiagnostics: renderDiagnostics || undefined,
        profiling: profileMode ? { mode: profileMode, file: capturedProfileFile } : undefined,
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
    () => {
      if (teardownTimedOut) process.exit(1);
    },
  );
}
