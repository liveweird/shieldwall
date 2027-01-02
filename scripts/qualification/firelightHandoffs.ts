import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { chromium, expect, type Page } from '@playwright/test';
import type { measureFirelightHandoffs } from './firelightHandoffScene.js';

const origin = process.env.SHIELDWALL_QUALIFICATION_BASE_URL;
const portFile = process.env.SHIELDWALL_QUALIFICATION_CDP_PORT_FILE;
const software = process.argv.includes('--software');
assert(origin, 'Set SHIELDWALL_QUALIFICATION_BASE_URL to a running Vite development server.');

async function openBrowser() {
  if (software)
    return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  assert(
    portFile,
    'Use qualify-native-chrome.sh with SHIELDWALL_QUALIFICATION_CASE=firelight-handoffs.',
  );
  const [port, path] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/u);
  assert(/^\d{1,5}$/u.test(port) && Number(port) > 0 && Number(port) <= 65_535);
  assert(/^\/devtools\/browser\/[a-f0-9-]+$/iu.test(path));
  const { address } = await lookup('host.docker.internal', { family: 4 });
  return chromium.connectOverCDP(`ws://${address}:${port}${path}`, { timeout: 10_000 });
}

async function measurePage(page: Page, shadowed: boolean, alternating: boolean) {
  // The host watchdog also covers a stalled page event loop, including evaluation startup.
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    watchdog = setTimeout(
      () => reject(new Error('Browser stopped responding during the firelight render window')),
      75_000,
    );
  });
  try {
    return await Promise.race([
      page.evaluate(
        async ({ shadowed, alternating }) => {
          const url = new URL('/scripts/qualification/firelightHandoffScene.ts', document.baseURI);
          const measurement: { measureFirelightHandoffs: typeof measureFirelightHandoffs } =
            await import(url.href);
          return measurement.measureFirelightHandoffs(shadowed, alternating);
        },
        { shadowed, alternating },
      ),
      deadline,
    ]);
  } finally {
    clearTimeout(watchdog);
  }
}

const browser = await openBrowser();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await context.addInitScript(() => {
  Object.assign(window, { __shieldwallRenderQualification: {} });
});
const report: unknown[] = [];
try {
  for (const renderer of software ? ['webgl'] : ['webgl', 'auto']) {
    for (const shadowed of [false, true]) {
      for (const alternating of software ? [false, true] : [false, true, true, false]) {
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', ({ message }) => errors.push(message));
        page.on('console', (message) => {
          if (message.type() !== 'error') return;
          const url = message.location().url;
          if (url && new URL(url).pathname === '/favicon.ico' && /404/.test(message.text())) return;
          errors.push(message.text());
        });
        try {
          await page.goto(
            new URL(`/?mode=command&arena=structures&structures=dry&renderer=${renderer}`, origin)
              .href,
          );
          const visual = page.locator('[data-fire-effects]');
          const tick = page
            .getByText('Battle tick', { exact: true })
            .locator('..')
            .locator('strong');
          const ready = { timeout: 90_000 };
          await expect(visual).toHaveAttribute('data-fire-warm-lights', '0', ready);
          await expect(tick).toHaveText('0', ready);
          await page.getByRole('button', { name: 'Overlook', exact: true }).click();
          const result = await measurePage(page, shadowed, alternating);
          report.push({ shadowed, alternating, ...result });
          assert.equal(result.graphics.backend, renderer === 'auto' ? 'WebGPU' : 'WebGL 2');
          if (!software)
            assert(
              !/swiftshader|unknown (?:vendor|renderer)/i.test(
                JSON.stringify(result.graphics.info),
              ),
            );
          assert.deepEqual(errors, []);
          await expect(tick).toHaveText('0');
          process.stderr.write(
            `${result.graphics.backend} shadows=${shadowed} alternating=${alternating}: ${result.handoffCount} handoffs, ${result.cubeFaces} cube faces, frame p95 ${result.frame.p95Ms.toFixed(2)} ms\n`,
          );
        } finally {
          await page.close();
        }
      }
    }
  }
  process.stdout.write(`${JSON.stringify({ status: 'complete', software, report }, null, 2)}\n`);
} catch (error) {
  process.stdout.write(`${JSON.stringify({ status: 'incomplete', software, report }, null, 2)}\n`);
  throw error;
} finally {
  await context.close();
  await browser.close();
}
