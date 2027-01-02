import { expect, test } from './battlefieldTest.js';
import { bridgeMapPoints, clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

const ready = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });

test('queues supported stops for both warriors and reforms on the far bank', async ({ page }) => {
  await page.goto('/?mode=command&arena=raised-bridge-company&renderer=webgl');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-bridge-company', ready);
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');

  await clickMapPoint(page, bridgeMapPoints.deck);
  await expect(lifecycle).toContainText(/Queue waypoint .* · Bridge deck · reed-bridge-company/);
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(lifecycle).toContainText(/Queue waypoint .* · Ground · reed-bridge-company/);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(2);
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(route).toHaveAttribute('data-endpoint-surface', 'ground');
  await expect(route).toHaveAttribute('data-kind', 'single-file');
  await expect(tick).toHaveText('0');

  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Battlefield canvas is unavailable.');
  const [deckX, deckY] = bridgeMapPoints.deck;
  await page.mouse.move(bounds.x + bounds.width * deckX, bounds.y + bounds.height * deckY);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await clickMapPoint(page, bridgeMapPoints.deck);
  const removed = lifecycle.getByRole('listitem').filter({ hasText: 'Remove waypoint' });
  await expect(removed.getByText('accepted', { exact: true })).toBeVisible();
  await expect(route).toHaveAttribute('data-stop-count', '1');
  await expect(route).toHaveAttribute('data-kind', 'single-file');

  await page.getByRole('button', { name: 'Hold position', exact: true }).click();
  await clickMapPoint(page, bridgeMapPoints.deck);
  await clickMapPoint(page, bridgeMapPoints.farBank);
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '1×', exact: true }).click();
  const level = detail(page, 'Current level');
  await expect(level).toContainText('South ramp', ready);
  await expect(level).toHaveText('Bridge deck', ready);
  await expect(level).toContainText('North ramp', ready);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
  await expect(level).toHaveText('Ground');
  await expectGroupPosition(page, -6, 12);

  const inspect = page.getByLabel('Inspect warrior');
  for (const [member, x] of [
    ['reed-bridge-walker', -6.5],
    ['reed-bridge-partner', -5.5],
  ] as const) {
    await inspect.selectOption(member);
    await expect(detail(page, 'Footing')).toHaveText('earth');
    const position = await detail(page, 'Selected warrior').textContent();
    const coordinates = position?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
    expect(Math.abs(Number(coordinates?.[1]) - x)).toBeLessThan(0.2);
    expect(Math.abs(Number(coordinates?.[2]) - 12)).toBeLessThan(0.2);
  }
});
