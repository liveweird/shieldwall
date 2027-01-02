import { expect, type Page } from '@playwright/test';
import type { WorkerRequest } from '../../packages/contracts/src/index.js';

const checkpointEvent = 'shieldwall-test-clock-checkpoint';

/** Route the next UI play request through the real Worker's fixed-tick stop. */
export async function installBattleClockCheckpoint(page: Page): Promise<void> {
  await page.addInitScript((eventName) => {
    let nextCheckpoint: number | undefined;
    window.addEventListener(eventName, (event) => {
      nextCheckpoint = (event as CustomEvent<number>).detail;
    });
    const postMessage = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message: WorkerRequest, ...rest: unknown[]) {
      if (
        nextCheckpoint !== undefined &&
        message?.messageKind === 'request' &&
        message.payload.kind === 'set-rate' &&
        message.payload.rate > 0
      ) {
        message = { ...message, payload: { ...message.payload, pauseAtTick: nextCheckpoint } };
        nextCheckpoint = undefined;
      }
      Reflect.apply(postMessage, this, [message, ...rest]);
    };
  }, checkpointEvent);
}

export async function advanceBattleToTick(
  page: Page,
  tick: number,
  rate: '1×' | '4×',
): Promise<void> {
  await page.evaluate(
    ({ name, detail }) => window.dispatchEvent(new CustomEvent(name, { detail })),
    { name: checkpointEvent, detail: tick },
  );
  await page.getByRole('button', { name: rate, exact: true }).click();
  const clock = page.getByRole('region', { name: 'Battle clock' });
  await expect(
    clock.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
  ).toHaveText(String(tick), { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}
