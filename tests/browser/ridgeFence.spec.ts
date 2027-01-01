import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

function detail(page: Page, name: string): Locator {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

async function switchReedLine(page: Page, preset: 'wounded' | 'gap') {
  const line = page.getByRole('combobox', { name: 'Reed line' });
  const ready = { timeout: 45_000 };
  await Promise.all([
    page.waitForURL(
      (url) =>
        url.searchParams.get('arena') === 'ridge-fence' &&
        url.searchParams.get('line') === preset &&
        url.searchParams.get('renderer') === 'webgl',
      { ...ready, waitUntil: 'commit' },
    ),
    line.selectOption(preset),
  ]);
  await expect(line).toHaveValue(preset, ready);
}

test('presents the intact and wounded Ridge and Fence lines through observed terrain', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ridge-fence&renderer=webgl');
  await expect(page.getByText('Ridge and Fence · Intact line · 12 versus 12')).toBeVisible();
  const line = page.getByRole('combobox', { name: 'Reed line' });
  await expect(line).toHaveValue('intact');
  await expect(page.getByRole('link', { name: 'Restart Ridge and Fence' })).toHaveAttribute(
    'href',
    /arena=ridge-fence.*line=intact.*renderer=webgl/,
  );

  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(groups.locator('option[value="reed-wall"]')).toHaveText('reed-wall · 8 members');
  await expect(groups.locator('option[value="reed-reserve"]')).toHaveText(
    'reed-reserve · 4 members',
  );

  const visuals = page.locator('[data-terrain-ground-vertices]');
  await expect(visuals).toBeVisible({ timeout: 45_000 });
  await expect
    .poll(async () => Number(await visuals.getAttribute('data-terrain-ground-vertices')))
    .toBeGreaterThan(0);
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-5');
  await expect
    .poll(async () =>
      Number.parseFloat((await detail(page, 'Ground elevation').textContent()) ?? ''),
    )
    .toBeGreaterThan(0);

  const tick = metric(page, 'Battle tick');
  const frozenTick = await tick.textContent();
  const visibleContacts = await metric(page, 'Visible enemies').textContent();
  const lastSeenContacts = await visuals.getAttribute('data-last-seen-count');
  const projection = page.locator('output[data-entity-id="reed-wall-5"][data-camera-y]');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(projection).toHaveAttribute('data-camera-y', /\d/);
  const overviewY = Number(await projection.getAttribute('data-camera-y'));
  await canvas.screenshot({ path: test.info().outputPath('ridge-fence-overview.png') });
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect
    .poll(async () => Number(await projection.getAttribute('data-camera-y')))
    .toBeLessThan(overviewY);
  await canvas.screenshot({ path: test.info().outputPath('ridge-fence-close.png') });
  await expect(tick).toHaveText(frozenTick!);
  await expect(metric(page, 'Visible enemies')).toHaveText(visibleContacts!);
  await expect(visuals).toHaveAttribute('data-last-seen-count', lastSeenContacts!);

  await switchReedLine(page, 'wounded');
  await expect(page.getByText('Ridge and Fence · Wounded line · 12 versus 12')).toBeVisible();
  await page.getByLabel('Selected group').selectOption('reed-wall');
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-2');
  await expect(detail(page, 'Wounds')).toContainText('left arm · cut · 28.0% severity');
  await expect(detail(page, 'Wounds')).toContainText('right leg · blunt · 34.0% severity');
  await expect(detail(page, 'Shield stance')).toHaveText('Braced');
  expect(errors).toEqual([]);
});

test('switches to the authored gap and reforms its seven surviving wall warriors', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ridge-fence&line=intact&renderer=webgl');
  await switchReedLine(page, 'gap');
  await expect(page.getByText('Ridge and Fence · Gap in the line · 11 versus 12')).toBeVisible();

  const groups = page.getByLabel('Selected group');
  await expect(groups).toHaveValue('reed-wall', { timeout: 45_000 });
  await expect(groups.locator('option[value="reed-wall"]')).toHaveText('reed-wall · 7 members');
  await expect(groups.locator('option[value="reed-reserve"]')).toHaveText(
    'reed-reserve · 4 members',
  );
  await expect(detail(page, 'Preferred formation')).toHaveText(
    'Shieldwall · 7 files · facing 180°',
  );
  await expect(
    page.getByLabel('Inspect warrior').locator('option[value="reed-wall-2"]'),
  ).toHaveCount(0);
  await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
  await expect(detail(page, 'Shield stance')).toHaveText('Braced');
  const authoredPosition = await detail(page, 'Selected warrior').textContent();

  await page.getByText('Formation', { exact: true }).click();
  await page.getByRole('button', { name: 'Shieldwall', exact: true }).click();
  await expect(page.getByLabel('Files per rank')).toHaveValue('7');
  await expect(page.getByLabel('Facing (degrees)')).toHaveValue('180');
  await page.getByRole('button', { name: 'Form formation' }).click();

  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(lifecycle).toContainText(/Form shieldwall · 7 files facing 180° · reed-wall r\d+/);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(detail(page, 'Movement')).toHaveText('arrived', { timeout: 45_000 });
  await expect(detail(page, 'Preferred formation')).toHaveText(
    'Shieldwall · 7 files · facing 180°',
  );
  await expect(detail(page, 'Selected warrior')).not.toHaveText(authoredPosition!);
  await expect(detail(page, 'Shield stance')).toHaveText('Braced');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  expect(errors).toEqual([]);
});
