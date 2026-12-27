import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import type { CDPSession } from '@playwright/test';
import { browserCommandDeadline } from './browserDeadline.js';

export type BrowserProfileMode = 'chrome-trace' | 'page-cpu';

const profileDirectory = '/run/shieldwall-profile';
const traceStreamTimeoutMs = 20_000;
const captureTimeoutMs = 45_000;
const cleanupTimeoutMs = 5_000;

export function browserProfileFile(mode: BrowserProfileMode, renderer: 'auto' | 'webgl') {
  return mode === 'chrome-trace'
    ? `${renderer}-4x-light-trace.json`
    : `${renderer}-4x-page.cpuprofile`;
}

async function traceMaximumRequestedRate<T>(
  session: CDPSession,
  outputPath: string,
  capture: () => Promise<T>,
): Promise<T> {
  let stream: string | undefined;
  let traceMayBeRunning = false;
  let resolveStream!: (stream: string | undefined) => void;
  const streamReady = new Promise<string | undefined>((resolve) => {
    resolveStream = resolve;
  });
  session.on('Tracing.tracingComplete', (event) => resolveStream(event.stream));
  try {
    traceMayBeRunning = true;
    await browserCommandDeadline(
      session.send('Tracing.start', {
        transferMode: 'ReturnAsStream',
        traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'blink.user_timing'] },
      }),
      'starting the Chrome trace',
    );
    const result = await browserCommandDeadline(
      capture(),
      'capturing the profiled frame sample',
      captureTimeoutMs,
    );
    await browserCommandDeadline(session.send('Tracing.end'), 'ending the Chrome trace');
    traceMayBeRunning = false;
    stream = await browserCommandDeadline(
      streamReady,
      'waiting for the Chrome trace stream',
      traceStreamTimeoutMs,
    );
    assert(stream, 'Chrome trace stream is missing.');
    const chunks: Buffer[] = [];
    const readDeadline = performance.now() + traceStreamTimeoutMs;
    while (true) {
      const remainingMs = readDeadline - performance.now();
      assert(remainingMs > 0, 'Timed out reading the Chrome trace stream.');
      const { data, base64Encoded, eof } = await browserCommandDeadline(
        session.send('IO.read', { handle: stream }),
        'reading the Chrome trace stream',
        remainingMs,
      );
      chunks.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'));
      if (eof) break;
    }
    await writeFile(outputPath, Buffer.concat(chunks));
    return result;
  } finally {
    if (stream)
      await browserCommandDeadline(
        session.send('IO.close', { handle: stream }),
        'closing the Chrome trace stream',
        cleanupTimeoutMs,
      ).catch(() => undefined);
    if (traceMayBeRunning)
      await browserCommandDeadline(
        session.send('Tracing.end'),
        'ending the Chrome trace during cleanup',
        cleanupTimeoutMs,
      ).catch(() => undefined);
    await browserCommandDeadline(
      session.detach(),
      'detaching the Chrome tracing session',
      cleanupTimeoutMs,
    ).catch(() => undefined);
  }
}

async function profileMaximumRequestedRate<T>(
  session: CDPSession,
  outputPath: string,
  capture: () => Promise<T>,
): Promise<T> {
  let profilerMayBeRunning = false;
  try {
    await browserCommandDeadline(session.send('Profiler.enable'), 'enabling the Chrome profiler');
    profilerMayBeRunning = true;
    await browserCommandDeadline(session.send('Profiler.start'), 'starting the Chrome profiler');
    const result = await browserCommandDeadline(
      capture(),
      'capturing the profiled frame sample',
      captureTimeoutMs,
    );
    const { profile } = await browserCommandDeadline(
      session.send('Profiler.stop'),
      'stopping the Chrome profiler',
    );
    profilerMayBeRunning = false;
    await writeFile(outputPath, JSON.stringify(profile));
    return result;
  } finally {
    if (profilerMayBeRunning)
      await browserCommandDeadline(
        session.send('Profiler.stop'),
        'stopping the Chrome profiler during cleanup',
        cleanupTimeoutMs,
      ).catch(() => undefined);
    await browserCommandDeadline(
      session.send('Profiler.disable'),
      'disabling the Chrome profiler',
      cleanupTimeoutMs,
    ).catch(() => undefined);
  }
}

export async function captureBrowserProfile<T>(options: {
  mode: BrowserProfileMode;
  renderer: 'auto' | 'webgl';
  pageSession: CDPSession;
  newBrowserSession: () => Promise<CDPSession>;
  capture: () => Promise<T>;
}): Promise<T> {
  const outputPath = `${profileDirectory}/${browserProfileFile(options.mode, options.renderer)}`;
  if (options.mode === 'page-cpu')
    return profileMaximumRequestedRate(options.pageSession, outputPath, options.capture);
  const session = await browserCommandDeadline(
    options.newBrowserSession(),
    'opening the Chrome tracing session',
  );
  return traceMaximumRequestedRate(session, outputPath, options.capture);
}
