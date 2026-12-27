import type { CDPSession } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureBrowserProfile } from '../../scripts/qualification/browserProfiling.js';

afterEach(() => vi.useRealTimers());

describe('captureBrowserProfile', () => {
  it('bounds a lost profiler start reply and still attempts cleanup', async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => undefined);
    const send = vi.fn((method: string) =>
      method === 'Profiler.start' || method === 'Profiler.stop' ? never : Promise.resolve({}),
    );
    const detach = vi.fn();
    const pageSession = { send, detach } as unknown as CDPSession;
    const capture = vi.fn();
    const newBrowserSession = vi.fn();

    const result = captureBrowserProfile({
      mode: 'page-cpu',
      renderer: 'auto',
      pageSession,
      newBrowserSession,
      capture,
    });
    const rejection = expect(result).rejects.toThrow('Timed out starting the Chrome profiler.');
    await vi.advanceTimersByTimeAsync(15_001);

    await rejection;
    expect(send.mock.calls).toEqual([
      ['Profiler.enable'],
      ['Profiler.start'],
      ['Profiler.stop'],
      ['Profiler.disable'],
    ]);
    expect(capture).not.toHaveBeenCalled();
    expect(newBrowserSession).not.toHaveBeenCalled();
    expect(detach).not.toHaveBeenCalled();
  });

  it('bounds the total stream read time and detaches after a stalled close', async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => undefined);
    let onTraceComplete: ((event: { stream: string }) => void) | undefined;
    const send = vi.fn(async (method: string) => {
      if (method === 'Tracing.end') onTraceComplete?.({ stream: 'trace-stream' });
      if (method === 'IO.read') {
        await new Promise((resolve) => setTimeout(resolve, 8_000));
        return { data: 'partial' };
      }
      if (method === 'IO.close') return never;
      return {};
    });
    const detach = vi.fn().mockResolvedValue(undefined);
    const tracingSession = {
      send,
      detach,
      on: vi.fn((event, listener: typeof onTraceComplete) => {
        expect(event).toBe('Tracing.tracingComplete');
        onTraceComplete = listener;
      }),
    } as unknown as CDPSession;
    const capture = vi.fn().mockResolvedValue('frame sample');
    const result = captureBrowserProfile({
      mode: 'chrome-trace',
      renderer: 'auto',
      pageSession: {} as CDPSession,
      newBrowserSession: vi.fn().mockResolvedValue(tracingSession),
      capture,
    });
    const rejection = expect(result).rejects.toThrow('Timed out reading the Chrome trace stream.');
    await vi.advanceTimersByTimeAsync(25_001);

    await rejection;
    expect(send.mock.calls.map(([method]) => method)).toEqual([
      'Tracing.start',
      'Tracing.end',
      'IO.read',
      'IO.read',
      'IO.read',
      'IO.close',
    ]);
    expect(capture).toHaveBeenCalledOnce();
    expect(detach).toHaveBeenCalledOnce();
  });

  it('ends a trace when the page itself stops answering', async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => undefined);
    const send = vi.fn((method: string) =>
      method === 'Tracing.end' ? never : Promise.resolve({}),
    );
    const detach = vi.fn().mockResolvedValue(undefined);
    const result = captureBrowserProfile({
      mode: 'chrome-trace',
      renderer: 'auto',
      pageSession: {} as CDPSession,
      newBrowserSession: vi.fn().mockResolvedValue({ send, detach, on: vi.fn() }),
      capture: () => never,
    });
    const rejection = expect(result).rejects.toThrow(
      'Timed out capturing the profiled frame sample.',
    );
    await vi.advanceTimersByTimeAsync(50_001);

    await rejection;
    expect(send.mock.calls).toEqual([['Tracing.start', expect.any(Object)], ['Tracing.end']]);
    expect(detach).toHaveBeenCalledOnce();
  });
});
