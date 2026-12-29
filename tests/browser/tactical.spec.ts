import { expect, test } from '@playwright/test';
import type { RenderQualificationSnapshot } from '../../src/battlefield/renderDiagnostics.js';

type RenderQualificationHost = {
  snapshot?: () => RenderQualificationSnapshot;
};

test('uses the observed 3D battlefield for camera inspection, paused orders and real formation travel', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    (
      window as Window & { __shieldwallRenderQualification?: RenderQualificationHost }
    ).__shieldwallRenderQualification = {};
  });
  await page.goto('/?mode=command&renderer=webgl');

  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  const motion = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const selectedGroup = page.getByLabel('Selected group');
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const projection = page.locator('.shieldwall-battlefield__projection');
  const cameraHeight = async () => Number(await projection.getAttribute('data-camera-y'));
  const zoomIn = async (targetHeight: number) => {
    await canvas.hover();
    await expect
      .poll(
        async () => {
          const height = await cameraHeight();
          if (height >= targetHeight) await page.mouse.wheel(0, -600);
          return height;
        },
        { intervals: [250, 500, 1000] },
      )
      .toBeLessThan(targetHeight);
  };

  await expect(canvas).toBeVisible();
  await expect(page.getByText('Visible warriors: 24', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByRole('button', { name: 'Focus group' })).toBeEnabled({ timeout: 45_000 });
  await selectedGroup.selectOption('reed-reserve');
  await expect(tick).toHaveText('0');
  const originalPosition = await position.textContent();
  expect(originalPosition).toMatch(/X -5\.00, Z 14\.00/);

  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-9');
  await expect.poll(cameraHeight).toBeGreaterThan(30);
  await zoomIn((await cameraHeight()) * 0.9);
  await page.getByRole('button', { name: 'Close inspection' }).click();
  await expect(projection).toHaveAttribute('data-warrior-detail', 'high');
  await expect.poll(cameraHeight).toBeLessThan(8);
  await zoomIn((await cameraHeight()) * 0.97);
  const arenaRect = await canvas.boundingBox();
  if (!arenaRect) throw new Error('The tactical camera did not produce a canvas.');
  await canvas.press('Escape');
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(
    arenaRect.x + arenaRect.width / 2 + 95,
    arenaRect.y + arenaRect.height / 2 + 75,
    { steps: 8 },
  );
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(
    arenaRect.x + arenaRect.width / 2 + 95,
    arenaRect.y + arenaRect.height / 2 + 115,
    { steps: 6 },
  );
  await page.mouse.up({ button: 'right' });
  await expect(selectedGroup).toHaveValue('');
  await selectedGroup.selectOption('reed-reserve');
  await expect(projection).toHaveAttribute('data-camera-y', /\d/);
  const camera = {
    x: Number(await projection.getAttribute('data-camera-x')),
    y: Number(await projection.getAttribute('data-camera-y')),
    z: Number(await projection.getAttribute('data-camera-z')),
  };
  expect(camera.y).toBeGreaterThanOrEqual(0.24);
  expect(camera.x > -5 && camera.x < 5 && camera.z > -3 && camera.z < -1 && camera.y < 1.1).toBe(
    false,
  );
  await expect(tick).toHaveText('0');
  await expect(selectedGroup).toHaveValue('reed-reserve');

  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeGreaterThan(30);
  const overviewRatio = await projection.getAttribute('data-x-ratio');
  const overview = await canvas.screenshot();
  await page.getByRole('button', { name: 'Focus group' }).click();
  const focused = await canvas.screenshot();
  expect(focused.equals(overview)).toBe(false);
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-9');
  await expect.poll(() => projection.getAttribute('data-x-ratio')).not.toBe(overviewRatio);
  const rect = await canvas.boundingBox();
  if (!rect) throw new Error('The tactical camera did not produce a canvas.');
  const projectedX = Number(await projection.getAttribute('data-x-ratio')) * rect.width;
  const projectedY = Number(await projection.getAttribute('data-y-ratio')) * rect.height;
  await canvas.click({ position: { x: projectedX, y: projectedY } });
  await expect(
    page.getByText('Selected warrior', { exact: true }).locator('..').locator('dd'),
  ).toContainText('reed-9');
  await page.getByRole('button', { name: 'Close inspection' }).click();
  const close = await canvas.screenshot();
  expect(close.equals(focused)).toBe(false);
  await expect(selectedGroup).toHaveValue('reed-reserve');
  await expect(tick).toHaveText('0');
  await expect(position).toHaveText(originalPosition!);

  await page.getByRole('button', { name: 'Focus group' }).click();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical camera did not produce a canvas.');
  await canvas.click({ button: 'right', position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(tick).toHaveText('0');

  await page.getByLabel('Destination X').fill('-5');
  await page.getByLabel('Destination Z').fill('20');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(position).toHaveText(originalPosition!);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(motion).toHaveText('arrived', { timeout: 30_000 });
  await expect(position).toHaveText('X -5.00, Z 20.00 m');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const pausedTick = await tick.textContent();
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(tick).toHaveText(pausedTick!);
  await expect(position).toHaveText('X -5.00, Z 20.00 m');
  const rigidShields = await page.evaluate(() => {
    return (
      window as Window & { __shieldwallRenderQualification?: RenderQualificationHost }
    ).__shieldwallRenderQualification?.snapshot?.().rigidShields;
  });
  expect(rigidShields).toEqual({
    mode: 'disabled',
    reason: 'webgpu-only',
    factions: 0,
    batchMeshes: 0,
    instances: 0,
    hiddenProxies: 0,
    reconciliations: 0,
  });
  expect(errors).toEqual([]);
});

test('renders only the player faction when the worker observation withholds enemy contacts', async ({
  page,
}) => {
  await page.goto('/?mode=command&renderer=webgl&vision=hidden');
  await expect(
    page.getByText('Enemy contacts', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('0');
  await expect(page.getByText('Visible warriors: 12', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByLabel('Selected group').locator('option[value^="reed-"]')).toHaveCount(2);
  await expect(page.getByText('Training policy: enemy contacts withheld')).toBeVisible();
});
