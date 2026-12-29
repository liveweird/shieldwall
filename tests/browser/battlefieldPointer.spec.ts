import { expect, test, type Locator } from '@playwright/test';

test.use({ deviceScaleFactor: 2 });

async function projectedPoint(
  canvas: Locator,
  projection: Locator,
  xAttribute: string,
  yAttribute: string,
) {
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The battlefield canvas has no bounds.');
  await expect(projection).toHaveAttribute(xAttribute, /\d/);
  await expect(projection).toHaveAttribute(yAttribute, /\d/);
  return {
    x: bounds.x + bounds.width * Number(await projection.getAttribute(xAttribute)),
    y: bounds.y + bounds.height * Number(await projection.getAttribute(yAttribute)),
  };
}

test('selects and highlights a friendly warrior on a high-density battlefield', async ({
  page,
}) => {
  await page.goto('/?mode=command&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const group = page.getByLabel('Selected group');
  const focus = page.getByRole('button', { name: 'Focus group' });
  const projection = page.locator('[data-camera-y]');
  const warrior = page.getByText('Selected warrior', { exact: true }).locator('..').locator('dd');

  await expect(focus).toBeEnabled({ timeout: 45_000 });
  await group.selectOption('reed-reserve');
  await focus.click();
  await expect(projection).toHaveAttribute('data-entity-id', 'reed-9');
  await canvas.scrollIntoViewIfNeeded();
  const aim = await projectedPoint(canvas, projection, 'data-x-ratio', 'data-y-ratio');
  await group.selectOption('reed-line');
  await canvas.scrollIntoViewIfNeeded();

  await page.mouse.move(aim.x, aim.y);
  await expect(canvas).toHaveCSS('cursor', 'pointer');
  await page.mouse.click(aim.x, aim.y);
  await expect(group).toHaveValue('reed-reserve');
  await expect(warrior).toContainText('reed-9');
  await expect(canvas).toHaveCSS('cursor', 'pointer');
  await page.getByRole('button', { name: 'Overlook' }).hover();
  await expect(canvas).toHaveCSS('cursor', 'auto');
});

test('right-clicks the focused ground point after orbit and resize at high density', async ({
  page,
}) => {
  await page.goto('/?mode=command&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const focus = page.getByRole('button', { name: 'Focus group' });
  await expect(focus).toBeEnabled({ timeout: 45_000 });
  await page.getByLabel('Selected group').selectOption('reed-reserve');
  await focus.click();
  await page.setViewportSize({ width: 1130, height: 760 });
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The battlefield canvas has no bounds.');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const projection = page.locator('[data-camera-y]');
  const cameraX = await projection.getAttribute('data-camera-x');
  await canvas.press('Escape');
  await page.mouse.move(x, y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 70, y + 35, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(lifecycle).toContainText('No commands submitted');

  await page.getByLabel('Selected group').selectOption('reed-reserve');
  await expect(projection).toHaveAttribute('data-camera-x', /[\d.]+/);
  await expect(projection).not.toHaveAttribute('data-camera-x', cameraX!);
  await canvas.scrollIntoViewIfNeeded();
  await page.mouse.click(x, y, { button: 'right' });
  await expect(lifecycle).toContainText('accepted');
  const destination = page.locator('.shieldwall-battlefield__destination');
  await expect(destination).toHaveAttribute('data-x', /\d/);
  await expect(destination).toHaveAttribute('data-z', /\d/);
  expect(Math.abs(Number(await destination.getAttribute('data-x')) + 5)).toBeLessThan(0.15);
  expect(Math.abs(Number(await destination.getAttribute('data-z')) - 14)).toBeLessThan(0.15);
});

test('sends a paused right-click move to the projected deck center at high density', async ({
  page,
}) => {
  await page.goto('/?mode=command&arena=raised-deck&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-ground-walker');
  const focus = page.getByRole('button', { name: 'Focus group' });
  const camera = page.locator('[data-camera-y]');
  await expect(camera).toHaveAttribute('data-camera-y', /\d/);
  const overviewY = await camera.getAttribute('data-camera-y');
  await focus.click();
  await expect(camera).not.toHaveAttribute('data-camera-y', overviewY!);
  await canvas.scrollIntoViewIfNeeded();
  const aim = await projectedPoint(
    canvas,
    page.locator('[data-raised-x-ratio]'),
    'data-raised-x-ratio',
    'data-raised-y-ratio',
  );
  await page.mouse.click(aim.x, aim.y, { button: 'right' });

  const destination = page.locator('[data-surface-id="raised-platform"]');
  await expect(destination).toHaveAttribute('data-y', '3');
  expect(Math.abs(Number(await destination.getAttribute('data-x')))).toBeLessThan(0.1);
  expect(Math.abs(Number(await destination.getAttribute('data-z')))).toBeLessThan(0.1);
  await expect(page.getByRole('region', { name: 'Command lifecycle' })).toContainText('accepted');
  await expect(tick).toHaveText('0');
});
