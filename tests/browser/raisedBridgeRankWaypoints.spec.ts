import { expect, test } from './battlefieldTest.js';
import { bridgeMapPoints, clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

const ready = { timeout: 60_000 };
const clearBank = [0.57447, 0.28588] as const;
const reason = 'Choose a bank with enough room for the whole rank.';
const arena = '/?mode=command&arena=raised-bridge-rank-waypoints&renderer=webgl';

test('validates each leg before issuing a round trip for all six warriors', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(arena);
  const plan = page.getByRole('button', { name: 'Plan waypoints', exact: true });
  const add = page.getByRole('button', { name: 'Add waypoint', exact: true });
  const issue = page.getByRole('button', { name: 'Issue route', exact: true });
  const stops = page.getByRole('list', { name: 'Planned waypoints' });
  const destinationZ = page.getByLabel('Destination Z');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  await expect(plan).toBeEnabled(ready);
  await expectGroupPosition(page, -6, -14);
  await plan.click();
  await expect(destinationZ).toHaveValue('14');
  await add.click();
  await expect(stops.getByRole('listitem')).toHaveCount(1);

  await destinationZ.fill('-12');
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription(reason);
  await destinationZ.fill('-14');
  await expect(add).toBeEnabled();
  await add.click();
  await expect(stops.getByRole('listitem')).toHaveCount(2);
  await issue.click();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
  await expect(route).toHaveAttribute('data-stop-count', '2', ready);

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(route).toHaveAttribute('data-stop-count', '1', ready);
  await expect(detail(page, 'Active intent')).toContainText('Z -14');
  await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
  await expectGroupPosition(page, -6, -14);
  await expect(detail(page, 'Current level')).toHaveText('Ground');
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
});

test('a viable second bank stop keeps its required first waypoint', async ({ page }) => {
  await page.goto(arena);
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const route = page.locator('[data-route-preview-scene]');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const hints = page.locator('.command-preview__field-hints');
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  await page.getByLabel('Destination Z').fill('12');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(reason);

  await clickMapPoint(page, clearBank);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2, ready);
  await expect(lifecycle).toContainText('Queue waypoint');
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(route).toHaveAttribute('data-endpoint-z', '12');

  await clickMapPoint(page, clearBank);
  await expect(hints).toContainText(reason);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(2);
  await expect(route).toHaveAttribute('data-stop-count', '2');

  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3, ready);
  await expect(lifecycle).toContainText('Remove waypoint');
  await expect(route).toHaveAttribute('data-stop-count', '1');
  await expect(route).toHaveAttribute('data-endpoint-z', '14');
});
