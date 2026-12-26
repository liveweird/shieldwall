import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import type { WorkerRequest } from '../../packages/contracts/src/index.js';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { createSandboxScenario } from '../../packages/simulation/src/sandboxScenario.js';
import { applyTerrain } from '../../packages/simulation/src/terrainScenario.js';
import { qualificationSetupUrl } from './fixtures.js';

const viewport = { width: 1920, height: 1080 };
const baseURL = process.env.SHIELDWALL_QUALIFICATION_BASE_URL ?? 'http://127.0.0.1:8080';
const cdpPortFile = process.env.SHIELDWALL_QUALIFICATION_CDP_PORT_FILE?.trim();
const configuredBudget = process.env.SHIELDWALL_QUALIFICATION_MAX_P95_MS;
const budgetMs = configuredBudget === undefined ? undefined : Number(configuredBudget);
if (budgetMs !== undefined && (!Number.isFinite(budgetMs) || budgetMs <= 0)) {
  throw new Error('SHIELDWALL_QUALIFICATION_MAX_P95_MS must be a positive number.');
}
const cliff = createCliffHamletScenario();
const muster = createSandboxScenario(JSON.parse(await readFile(qualificationSetupUrl, 'utf8')));
const arena = applyTerrain(
  {
    ...cliff,
    skirmish: { ...cliff.skirmish!, aiFactionIds: [] },
    groups: muster.groups.map(({ groupId, factionId, memberIds }) => ({
      groupId,
      factionId,
      memberIds,
      initialOrder: { kind: 'hold' },
    })),
    // Two 10×10 musters on the flat ground between the hamlet buildings.
    entities: cliff.factionIds.flatMap((factionId) =>
      muster.entities
        .filter((entity) => entity.factionId === factionId)
        .map((entity, index) => {
          const reed = factionId === 'reed';
          const rank = Math.floor(index / 10);
          const file = index % 10;
          return {
            ...entity,
            facingRadians: reed ? Math.PI / 2 : (3 * Math.PI) / 2,
            positionMeters: {
              x: (reed ? -1 : 1) * (2.5 + rank * 0.9),
              y: 0,
              z: -26 + file * 0.9,
            },
          };
        }),
    ),
  },
  cliff.terrain!,
);

async function openBrowser() {
  if (!cdpPortFile) {
    return chromium.launch({
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
  }
  const [port, path] = (await readFile(cdpPortFile, 'utf8')).trim().split(/\r?\n/u);
  if (
    !/^\d{1,5}$/u.test(port) ||
    Number(port) < 1 ||
    Number(port) > 65_535 ||
    !/^\/devtools\/browser\/[a-z\d-]+$/iu.test(path ?? '')
  ) {
    throw new Error('Invalid Chrome DevToolsActivePort file.');
  }
  const host = await lookup('host.docker.internal', { family: 4 });
  try {
    return await chromium.connectOverCDP(`ws://${host.address}:${port}${path}`, {
      timeout: 10_000,
    });
  } catch {
    throw new Error('Could not connect to the configured Chrome session.');
  }
}

const browser = await openBrowser();
try {
  const page = await browser.newPage({ baseURL, viewport, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Use the production renderer and Worker, retaining the arena, clock, and line-of-sight rules.
  await page.addInitScript((scenario) => {
    const OriginalWorker = window.Worker;
    window.Worker = class extends OriginalWorker {
      override postMessage(
        request: WorkerRequest,
        options?: Transferable[] | StructuredSerializeOptions,
      ) {
        const payload = request.payload;
        const message =
          payload?.kind === 'initialize' && payload.scenario.scenarioId === scenario.scenarioId
            ? { ...request, payload: { ...payload, scenario } }
            : request;
        super.postMessage(message, Array.isArray(options) ? { transfer: options } : options);
      }
    };
  }, arena);

  await page.goto('/?mode=command&arena=cliff-hamlet&renderer=webgl');
  const art = page.locator('[data-arena-art="cliff-hamlet"]');
  const canvas = page.locator('canvas');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(art).toHaveText('Visible warriors: 200', { timeout: 60_000 });
  await expect(tick).toHaveText('0');
  await page.getByLabel('Inspect warrior').selectOption('reed-spearmen-1');
  const projection = page.locator('output[data-entity-id="reed-spearmen-1"]');

  async function sample(camera: string, detail: 'high' | 'low') {
    process.stderr.write(`Sampling ${camera} at tick zero\n`);
    await page.getByRole('button', { name: camera, exact: true }).click();
    await expect(projection).toHaveAttribute('data-warrior-detail', detail, { timeout: 30_000 });
    await page.getByLabel('Tactical battlefield', { exact: true }).scrollIntoViewIfNeeded();
    const frames = await page.evaluate(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          (async () => {
            const start = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
            let previous = start;
            const intervals: number[] = [];
            while (previous - start < 6_000) {
              const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
              intervals.push(now - previous);
              previous = now;
            }
            return intervals;
          })(),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Browser frames stopped.')), 20_000);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    });
    expect(frames.length).toBeGreaterThan(0);
    frames.sort((a, b) => a - b);
    await expect(art).toHaveText('Visible warriors: 200');
    await expect(tick).toHaveText('0');
    const highDetailWarriors = Number(await art.getAttribute('data-high-detail-warriors'));
    const lowDetailWarriors = Number(await art.getAttribute('data-low-detail-warriors'));
    expect(highDetailWarriors + lowDetailWarriors).toBe(200);
    return {
      camera,
      visibleWarriors: 200,
      highDetailWarriors,
      lowDetailWarriors,
      frames: frames.length,
      framesPerSecond: (1_000 * frames.length) / frames.reduce((sum, frame) => sum + frame, 0),
      p50Ms: frames[Math.ceil(frames.length * 0.5) - 1],
      p95Ms: frames[Math.ceil(frames.length * 0.95) - 1],
    };
  }

  const result = {
    arena: arena.scenarioId,
    browser: browser.version(),
    browserMode: cdpPortFile ? 'host-chrome' : 'software-swiftshader',
    graphics: await canvas.evaluate((element) => {
      const context = (element as HTMLCanvasElement).getContext('webgl2');
      const debug = context?.getExtension('WEBGL_debug_renderer_info');
      return {
        backend: context?.getParameter(context.VERSION) as string | undefined,
        adapter: debug
          ? (context?.getParameter(debug.UNMASKED_RENDERER_WEBGL) as string | undefined)
          : undefined,
        width: context?.drawingBufferWidth,
        height: context?.drawingBufferHeight,
      };
    }),
    fixture: 'Paused 100 versus 100 muster with line of sight',
    viewport,
    ...(budgetMs === undefined ? {} : { budgetMs }),
    views: [await sample('Overlook', 'low'), await sample('Close inspection', 'high')],
  };
  expect(errors).toEqual([]);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (budgetMs !== undefined) {
    for (const { camera, p95Ms } of result.views) {
      expect(p95Ms, `${camera} p95 frame interval`).toBeLessThanOrEqual(budgetMs);
    }
  }
} finally {
  await browser.close();
}
