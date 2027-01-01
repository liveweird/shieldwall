import { test as base } from '@playwright/test';

export { expect, type Locator, type Page } from '@playwright/test';

function retainBattlefieldResourceTimings(): void {
  // The development build can load Babylon after Chromium's default 250 entries.
  performance.setResourceTimingBufferSize(1_500);
}

export const test = base.extend({
  context: async ({ context }, run) => {
    await context.addInitScript(retainBattlefieldResourceTimings);
    await run(context);
  },
});
