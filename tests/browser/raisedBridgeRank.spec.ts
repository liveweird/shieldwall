import { expect, test } from './battlefieldTest.js';
import { clickMapPoint, detail, expectGroupPosition } from './bridgeMap.js';

// Normalized ground targets from this arena's standard Overlook camera.
const tightBank = [0.57617, 0.31179] as const;
const clearBank = [0.57447, 0.28588] as const;
const ready = { timeout: 45_000 };

test('takes the six-warrior rank across the bridge with an ordinary Move', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?mode=command&arena=raised-bridge-rank&renderer=webgl');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const move = page.getByRole('button', { name: 'Issue move', exact: true });
  const level = page.getByLabel('Destination level');
  const destinationZ = page.getByLabel('Destination Z');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const reason = 'Choose a bank with enough room for the whole rank.';
  await expect(overlook).toBeEnabled(ready);
  await overlook.click();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-bridge-company');
  await expect(detail(page, 'Preferred formation')).toContainText('6 files');
  await expectGroupPosition(page, -6, -14);

  await level.selectOption('raised-platform');
  await destinationZ.fill('0');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(reason);
  await level.selectOption('ground');
  await destinationZ.fill('12');
  await expect(move).toBeDisabled();
  await expect(move).toHaveAccessibleDescription(reason);
  await clickMapPoint(page, tightBank);
  await expect(page.locator('.command-preview__field-hints')).toContainText(reason);
  await expect(lifecycle.getByRole('listitem')).toHaveCount(0);

  await destinationZ.fill('14');
  await expect(move).toBeEnabled();
  await page.getByRole('button', { name: 'Preview route', exact: true }).click();
  const route = page.locator('[data-route-preview-scene]');
  await expect(route).toHaveAttribute('data-kind', 'single-file', ready);
  await expect(route).toHaveAttribute('data-endpoint-surface', 'ground');
  await expect(route).toHaveAttribute('data-endpoint-z', '14');
  await clickMapPoint(page, clearBank);
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
  await expect(lifecycle).toContainText('Move to X');
  await expect(lifecycle).not.toContainText('Queue waypoint');

  const support = detail(page, 'Current level');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(support).toContainText('South ramp', ready);
  await expect(support).toContainText('Bridge deck', ready);
  await expect(support).toContainText('North ramp', ready);
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 95_000 });
  await expect(support).toHaveText('Ground');
  await expectGroupPosition(page, -6, 14);
  await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1);
  const inspect = page.getByLabel('Inspect warrior');
  for (let index = 0; index < 6; index += 1) {
    await inspect.selectOption(`reed-bridge-file-${index + 1}`);
    const position = await detail(page, 'Selected warrior').textContent();
    const match = position?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
    expect(Math.abs(Number(match?.[1]) - (index - 8.5))).toBeLessThan(0.2);
    expect(Math.abs(Number(match?.[2]) - 14)).toBeLessThan(0.2);
  }
});
