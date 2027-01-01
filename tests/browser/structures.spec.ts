import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function pauseWhenAttribute(
  locator: Locator,
  attribute: string,
  expected: string,
): Promise<void> {
  await locator.evaluate(
    (value, [name, target]) => {
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!pause) throw new Error('Missing pause control');
      const stop = () => {
        if (value.getAttribute(name) !== target) return false;
        pause.click();
        return true;
      };
      if (stop()) return;
      const observer = new MutationObserver(() => {
        if (!stop()) return;
        observer.disconnect();
      });
      observer.observe(value, { attributes: true, attributeFilter: [name] });
    },
    [attribute, expected],
  );
}

async function pauseAtTick(page: Page, minimumTick: number): Promise<void> {
  const tick = metric(page, 'Battle tick');
  await tick.evaluate((value, minimum) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const stop = () => {
      if (Number(value.textContent) < minimum) return false;
      pause.click();
      return true;
    };
    if (stop()) return;
    const observer = new MutationObserver(() => {
      if (!stop()) return;
      observer.disconnect();
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });
  }, minimumTick);
}

async function previewRoute(page: Page, x: string, z: string): Promise<Locator> {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Preview route' }).click();
  return page.getByRole('status').filter({ hasText: 'Terrain route estimate' });
}

test('dry Timber Gate burns, collapses, and opens the observed route while actively paused', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=structures&structures=dry&renderer=webgl');

  await expect(page.getByText('Timber Gate · Dry timber')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Gate conditions' })).toHaveValue('dry');
  await expect(page.getByRole('link', { name: 'Restart Timber Gate' })).toHaveAttribute(
    'href',
    /arena=structures.*structures=dry/,
  );
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-crossing');

  const gate = page.locator('.command-preview__structure-status');
  const visual = page.locator('[data-structure-count]');
  await expect(gate).toHaveAttribute('data-gate-state', 'intact', { timeout: 45_000 });
  await expect(gate).toHaveAttribute('data-gate-visibility', /visible|last-seen/);
  await expect(visual).toHaveAttribute('data-gate-status', 'intact');
  await expect(visual).toHaveAttribute('data-gate-solid-bounds', '-3.2,3.2,-1.2,1.2');
  await expect(visual).toHaveAttribute('data-structure-pickable-meshes', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-structure-shadow-casters', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-structure-debris-meshes', '0');

  const blocked = await previewRoute(page, '-0.5', '0');
  await expect(blocked).toContainText('Unreachable in known terrain');
  await page.getByLabel('Destination Z').fill('-9');
  const detour = await previewRoute(page, '-0.5', '-9');
  await expect(detour).toContainText(/Formation-width route|Single-file corridor/);
  await page.screenshot({ path: test.info().outputPath('timber-gate-dry-standing.png') });

  await pauseWhenAttribute(gate, 'data-gate-state', 'burning');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(gate).toHaveAttribute('data-gate-state', 'burning', { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 45_000 },
  );
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  await expect(visual).toHaveAttribute('data-gate-status', 'burning');
  const burningTick = Number(await metric(page, 'Battle tick').textContent());
  expect(burningTick).toBeGreaterThanOrEqual(45);
  expect(burningTick).toBeLessThan(220);

  // Limit the tick jump between rendered observations around collapse.
  await pauseWhenAttribute(gate, 'data-gate-state', 'destroyed');
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(gate).toHaveAttribute('data-gate-state', 'destroyed', { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 60_000 },
  );
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  await expect(gate.getByText('Open', { exact: true })).toBeVisible();
  const destroyedTick = await metric(page, 'Battle tick').textContent();
  expect(Number(destroyedTick)).toBeLessThanOrEqual(260);
  await expect(visual).toHaveAttribute('data-gate-status', 'destroyed');
  await expect(visual).not.toHaveAttribute('data-gate-solid-bounds', /.+/);
  await expect(visual).toHaveAttribute('data-structure-pickable-meshes', '0');
  await expect(visual).toHaveAttribute('data-structure-shadow-casters', '0');
  await expect(visual).toHaveAttribute('data-structure-debris-meshes', /^[1-9]\d*$/);

  const recovered = await previewRoute(page, '-0.5', '0');
  await expect(recovered).toContainText(/Formation-width route|Single-file corridor/);
  await expect(page.locator('[data-route-preview-scene]')).toHaveAttribute('data-endpoint-z', '0');
  await page.getByRole('button', { name: 'Overlook' }).click();
  await expect(metric(page, 'Battle tick')).toHaveText(destroyedTick!);
  await expect(visual).toHaveAttribute('data-gate-status', 'destroyed');
  await expect(visual).toHaveAttribute('data-structure-debris-meshes', /^[1-9]\d*$/);
  await page.screenshot({ path: test.info().outputPath('timber-gate-dry-collapsed.png') });
  expect(errors).toEqual([]);
});

test('wet Timber Gate remains standing without observed fire', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=structures&structures=wet&renderer=webgl');

  await expect(page.getByText('Timber Gate · Saturated timber')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Gate conditions' })).toHaveValue('wet');
  const gate = page.locator('.command-preview__structure-status');
  const visual = page.locator('[data-structure-count]');
  await expect(gate).toHaveAttribute('data-gate-state', 'intact', { timeout: 45_000 });
  await expect(visual).toHaveAttribute('data-gate-status', 'intact');
  await expect(visual).toHaveAttribute('data-gate-solid-bounds', '-3.2,3.2,-1.2,1.2');

  await pauseAtTick(page, 240);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect
    .poll(async () => Number(await metric(page, 'Battle tick').textContent()))
    .toBeGreaterThanOrEqual(240);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 60_000 },
  );
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  const frozenTick = await metric(page, 'Battle tick').textContent();
  await expect(gate).toHaveAttribute('data-gate-state', 'intact');
  await expect(gate.getByText('Blocked', { exact: true })).toBeVisible();
  await expect(visual).toHaveAttribute('data-fire-effects', '0');
  await expect(visual).toHaveAttribute('data-structure-pickable-meshes', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-structure-shadow-casters', /^[1-9]\d*$/);
  await expect(visual).toHaveAttribute('data-structure-debris-meshes', '0');
  const blocked = await previewRoute(page, '-0.5', '0');
  await expect(blocked).toContainText('Unreachable in known terrain');
  await expect(metric(page, 'Battle tick')).toHaveText(frozenTick!);
  await page.screenshot({ path: test.info().outputPath('timber-gate-wet-standing.png') });
  expect(errors).toEqual([]);
});
