import { expect, test, type Page } from '@playwright/test';

const FERRY_ID = 'reed-ferry';
const CARGO_ID = 'reed-supply-crate';

async function moveSelectedGroup(page: Page, x: string, z: string) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function completeTransfer(page: Page, buttonName: 'Board ferry' | 'Load cargo') {
  await expect(page.getByRole('button', { name: buttonName, exact: true })).toBeEnabled();
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  if (buttonName === 'Board ferry') {
    await expect(page.getByRole('status', { name: 'Ferry transfer status' })).toHaveAttribute(
      'data-transfer-phase',
      'aboard',
    );
  } else {
    await expect(page.getByRole('status', { name: 'Ferry cargo status' })).toHaveAttribute(
      'data-cargo-location',
      `aboard:${FERRY_ID}`,
    );
  }
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function unloadCargo(page: Page, landingId: 'north-landing' | 'south-landing') {
  await expect(page.getByRole('button', { name: 'Unload cargo', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Unload cargo', exact: true }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Ferry cargo status' })).toHaveAttribute(
    'data-cargo-location',
    `shore:${landingId}`,
  );
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

test('carries cargo around Reed Shoal and returns through the authored channel', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 820, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-route&renderer=webgl');
  await expect(page.getByText('Reed Shoal · Cargo passage')).toBeVisible();
  const ferryStatus = page.getByRole('status', { name: 'Ferry transfer status' });
  const routeStatus = page.getByRole('status', { name: 'Ferry route status' });
  const routeTelemetry = page.getByLabel('Ferry route telemetry');
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 45_000 });
  await expect(routeStatus).toHaveAttribute('data-route-motion', 'docked');
  await expect(routeTelemetry).toContainText(/Heading \d+(?:\.\d+)?° · 0\.0 m\/s/);
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID);
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'shore:south-landing');

  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '15');
  await completeTransfer(page, 'Board ferry');
  await completeTransfer(page, 'Load cargo');

  const channelStates = await routeStatus.evaluateHandle((status) => {
    const observed = new Map<string, string>();
    const record = () => {
      const state = `${status.getAttribute('data-route-motion')}:${status.getAttribute('data-route-progress')}`;
      observed.set(state, status.textContent?.trim() ?? '');
    };
    const observer = new MutationObserver(record);
    observer.observe(status, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    return { observed, observer };
  });
  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect
    .poll(() => channelStates.evaluate(({ observed }) => observed.get('turning:2/3')), {
      timeout: 45_000,
    })
    .toContain('Turning for channel leg 2 of 3');
  expect(await channelStates.evaluate(({ observed }) => observed.get('sailing:1/3'))).toContain(
    'Sailing channel leg 1 of 3',
  );
  await channelStates.evaluate(({ observer }) => observer.disconnect());
  await channelStates.dispose();
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('reed-shoal-channel.png') });
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await expect(routeStatus).toHaveAttribute('data-route-progress', 'docked');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await unloadCargo(page, 'north-landing');
  await completeTransfer(page, 'Load cargo');
  await page.getByRole('button', { name: 'Cross to other landing' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'crossing');
  await expect(ferryStatus).toHaveAttribute('data-ferry-phase', 'docked', { timeout: 60_000 });
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  await unloadCargo(page, 'south-landing');
  await page.getByRole('button', { name: 'Disembark' }).click();
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(ferryStatus).toHaveAttribute('data-transfer-phase', 'empty');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', 'shore:south-landing');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('reed-shoal-round-trip.png') });
  expect(errors).toEqual([]);
});
