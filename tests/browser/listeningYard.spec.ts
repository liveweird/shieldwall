import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

async function expectNoEnemyDisclosure(page: Page) {
  const visuals = page.locator('.shieldwall-battlefield__status');
  await expect(metric(page, 'Visible enemies')).toHaveText('0');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('0');
  await expect(visuals).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visuals).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visuals).toHaveAttribute('data-pickable-contacts', '0');
}

test('reports hidden footsteps by direction without disclosing the patrol', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });

  await page.goto('/?mode=command&arena=listening-yard&renderer=webgl');
  await expect(page.getByText('Listening Yard · Quiet ground')).toBeVisible();
  const layout = page.getByRole('combobox', { name: 'Listening conditions' });
  await expect(layout).toHaveValue('quiet');
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-listener');

  const reports = page.getByRole('region', { name: 'Heard footsteps' });
  const play = page.getByRole('button', { name: '1×', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(reports).toHaveAttribute('data-heard-report-count', '0', { timeout: 45_000 });
  await expect(reports).toContainText('Direction only · side and range unknown');
  await expectNoEnemyDisclosure(page);

  await play.click();
  await expect
    .poll(() => numericAttribute(reports, 'data-heard-report-count'), { timeout: 60_000 })
    .toBeGreaterThan(0);
  await pause.click();
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', /^[1-9]\d*$/u);
  await expect(reports.getByRole('list', { name: 'Heard footstep reports' })).toBeVisible();
  await expect(reports).toContainText(
    /North|North-east|East|South-east|South|South-west|West|North-west/u,
  );
  await expect(reports).toContainText(/Fresh|Recent|Fading/u);
  await expect(reports).toContainText('Listener reed-listener-1');
  await expect(reports).toHaveAttribute('data-heard-listener-x', '0');
  await expect(reports).toHaveAttribute('data-heard-listener-z', '5');
  await expectNoEnemyDisclosure(page);

  const pausedTick = await metric(page, 'Battle tick').textContent();
  const pausedVisibleEnemies = await metric(page, 'Visible enemies').textContent();
  const pausedLastSeenEnemies = await metric(page, 'Last-seen enemies').textContent();
  const pausedReport = await reports.textContent();
  const reportToggle = page.getByRole('checkbox', { name: 'Show footstep reports' });
  await expect(reportToggle).toBeChecked();
  await reportToggle.uncheck();
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '0');
  await expect(reports.getByRole('list', { name: 'Heard footstep reports' })).toHaveCount(0);
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick!);
  await expect(metric(page, 'Visible enemies')).toHaveText(pausedVisibleEnemies!);
  await expect(metric(page, 'Last-seen enemies')).toHaveText(pausedLastSeenEnemies!);
  await reportToggle.check();
  await expect(reports).toHaveAttribute('data-heard-report-count', /^[1-9]\d*$/u);
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', /^[1-9]\d*$/u);
  await expect(reports.getByRole('list', { name: 'Heard footstep reports' })).toBeVisible();
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick!);
  await expect(metric(page, 'Visible enemies')).toHaveText(pausedVisibleEnemies!);
  await expect(metric(page, 'Last-seen enemies')).toHaveText(pausedLastSeenEnemies!);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(metric(page, 'Battle tick')).toHaveText(pausedTick!);
  await expect(reports).toHaveText(pausedReport!);
  await page
    .getByLabel('Tactical battlefield', { exact: true })
    .screenshot({ path: test.info().outputPath('quiet-footstep-bearing.png') });

  await layout.selectOption('rain');
  await expect(page).toHaveURL(/arena=listening-yard.*listening-layout=rain/u);
  await expect(page.getByText('Listening Yard · Heavy rain')).toBeVisible();
  await expect(layout).toHaveValue('rain');
  await expect(reports).toHaveAttribute('data-heard-report-count', '0', { timeout: 45_000 });
  await expectNoEnemyDisclosure(page);
  await play.click();
  await expect
    .poll(async () => Number(await metric(page, 'Battle tick').textContent()), {
      timeout: 30_000,
    })
    .toBeGreaterThanOrEqual(40);
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await pause.click();
  await expectNoEnemyDisclosure(page);

  await page.getByRole('link', { name: 'Restart Listening Yard' }).click();
  await expect(metric(page, 'Battle tick')).toHaveText('0', { timeout: 45_000 });
  await expect(layout).toHaveValue('rain');
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('2');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await play.click();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  await expect
    .poll(() => numericAttribute(reports, 'data-heard-report-count'), { timeout: 60_000 })
    .toBeGreaterThan(0);
  await pause.click();
  await expect(reports).toHaveAttribute('data-heard-listener-x', '0');
  const rainListenerZ = await numericAttribute(reports, 'data-heard-listener-z');
  expect(rainListenerZ).toBeGreaterThanOrEqual(2);
  expect(rainListenerZ).toBeLessThan(3);
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', /^[1-9]\d*$/u);
  await expectNoEnemyDisclosure(page);
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(reports).toHaveAttribute('data-heard-listener-z', String(rainListenerZ));
  await page
    .getByLabel('Tactical battlefield', { exact: true })
    .screenshot({ path: test.info().outputPath('rain-close-listener-bearing.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Perception', { exact: true }).click();
  const sight = page.getByRole('region', { name: 'Estimated sight · standing person' });
  const [sightBox, reportBox] = await Promise.all([sight.boundingBox(), reports.boundingBox()]);
  expect(sightBox).not.toBeNull();
  expect(reportBox).not.toBeNull();
  if (sightBox && reportBox) expect(sightBox.y + sightBox.height).toBeLessThan(reportBox.y);

  expect(errors).toEqual([]);
});
