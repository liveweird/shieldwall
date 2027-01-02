import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

async function northBankPoint(page: Page, x: number, z: number) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const ratio = await page.evaluate(
    async ({ x, z }) => {
      const source = performance
        .getEntriesByType('resource')
        .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
      if (!source) throw new Error('Missing Babylon resource');
      const { EngineStore, Matrix, Vector3 } = (await import(
        source
      )) as typeof import('@babylonjs/core');
      const scene = EngineStore.LastCreatedScene;
      const camera = scene?.activeCamera;
      if (!scene || !camera) throw new Error('Missing tactical camera');
      const { width, height } = scene.getEngine().getRenderingCanvas()!;
      const point = Vector3.Project(
        new Vector3(x, 0, z),
        Matrix.Identity(),
        scene.getTransformMatrix(),
        camera.viewport.toGlobal(width, height),
      );
      return { x: point.x / width, y: point.y / height };
    },
    { x, z },
  );
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('The tactical battlefield has no bounds.');
  return { x: bounds.x + ratio.x * bounds.width, y: bounds.y + ratio.y * bounds.height };
}

test('adds and removes ordinary seated rider stops before crossing the ford', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?mode=command&arena=mounted-passage&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const commands = page.getByRole('group', { name: 'Battlefield commands' });
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  const route = page.locator('[data-route-preview-scene]');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(overlook).toBeEnabled(ready);
  await page.getByRole('button', { name: 'Prepare south rider', exact: true }).click();
  await commands.getByRole('button', { name: 'Mount horse', exact: true }).click();
  await play.click();
  const dismount = commands.getByRole('button', { name: 'Dismount', exact: true });
  await expect(dismount).toBeEnabled(ready);
  await pause.click();
  await overlook.click();
  await expect(page.locator('.command-preview__field-hints')).toContainText(
    'Click ground to add a stop',
  );
  await expect(page.getByRole('button', { name: 'Plan waypoints', exact: true })).toHaveCount(0);

  const first = await northBankPoint(page, -1, 9);
  const middle = await northBankPoint(page, -2.5, 9.5);
  const last = await northBankPoint(page, -4, 9);
  for (const point of [first, middle, last]) {
    await page.mouse.move(point.x, point.y);
    await expect(canvas).toHaveAttribute('data-pointer-action', 'waypoint');
    await page.mouse.click(point.x, point.y);
  }
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(3);
  await expect(route).toHaveAttribute('data-stop-count', '3');
  await expect(route).toHaveAttribute('data-kind', 'formation');
  const x = await page.getByLabel('Destination X').inputValue();
  const z = await page.getByLabel('Destination Z').inputValue();

  await page.mouse.move(middle.x, middle.y);
  await expect(canvas).toHaveAttribute('data-pointer-action', 'remove-waypoint');
  await page.mouse.click(middle.x, middle.y);
  const removal = lifecycle.getByRole('listitem').filter({ hasText: 'Remove waypoint' });
  await expect(removal.getByText('accepted', { exact: true })).toBeVisible();
  await expect(route).toHaveAttribute('data-stop-count', '2');
  await expect(route).toHaveAttribute('data-endpoint-x', x);
  await expect(route).toHaveAttribute('data-endpoint-z', z);

  await page.getByRole('button', { name: '4×', exact: true }).click();
  const detail = (label: string) =>
    page.getByText(label, { exact: true }).locator('..').locator('dd');
  await expect(removal.getByText('executed', { exact: true })).toBeVisible(ready);
  await expect(detail('Movement')).toHaveText('arrived', { timeout: 100_000 });
  await expect(detail('Active intent')).toHaveText(`Move to X ${x}, Z ${z}`);
  await expect(dismount).toBeEnabled();
});
