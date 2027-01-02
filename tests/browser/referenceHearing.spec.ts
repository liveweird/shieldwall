import { expect, test, type Locator, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function numericAttribute(locator: Locator, name: string): Promise<number> {
  return Number(await locator.getAttribute(name));
}

async function expectNoDisclosure(page: Page, reports: Locator, tick = '0') {
  await expect(metric(page, 'Battle tick')).toHaveText(tick);
  await expect(metric(page, 'Visible enemies')).toHaveText('0');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('0');
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '0');
}

test('switches one paused reference estimate between sight and footsteps without disclosure', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });
  await page.goto('/?mode=command&arena=listening-yard&renderer=webgl');

  await expect(page.getByText('Listening Yard · Quiet ground')).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-listener', {
    timeout: 45_000,
  });
  await page.getByLabel('Inspect warrior').selectOption('reed-listener-1');

  await page.getByText('Perception', { exact: true }).click();
  const modality = page.getByRole('combobox', { name: 'Estimate modality' });
  const mode = page.getByRole('combobox', { name: 'Estimated overlay mode' });
  const status = page.locator('.shieldwall-battlefield__sight-status');
  const reports = page.getByRole('region', { name: 'Heard footsteps' });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await expect(modality).toHaveValue('sight');
  await expect(mode).toHaveValue('off');
  await expect(modality.getByRole('option', { name: 'Reference melee clash' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Estimated sight mode' })).toHaveCount(0);
  await expectNoDisclosure(page, reports);

  await modality.selectOption('hearing');
  await expect(
    page.getByRole('region', { name: 'Estimated reference footsteps · walking person' }),
  ).toBeVisible();
  await mode.selectOption('warrior');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-estimate-kind', 'hearing');
  await expect(status).toHaveAttribute('data-sight-samples', '0');
  await expect(status).toHaveAttribute('data-sight-observers', '1');
  await expect(status).toHaveAttribute('data-sight-meshes', '1');
  await expect
    .poll(() => numericAttribute(status, 'data-hearing-samples'))
    .toBeGreaterThanOrEqual(8);
  const quietHearingSamples = await numericAttribute(status, 'data-hearing-samples');
  await expectNoDisclosure(page, reports);

  await modality.selectOption('sight');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-estimate-kind', 'sight');
  await expect(status).toHaveAttribute('data-hearing-samples', '0');
  await expect.poll(() => numericAttribute(status, 'data-sight-samples')).toBeGreaterThan(0);
  await expect(status).toHaveAttribute('data-sight-meshes', '1');

  await modality.selectOption('hearing');
  await mode.selectOption('group');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-estimate-kind', 'hearing');
  await expect(status).toHaveAttribute('data-sight-observers', '1');
  const sampledTick = await numericAttribute(status, 'data-sight-sampled-tick');
  const sampledCount = await numericAttribute(status, 'data-hearing-samples');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await expect(status).toHaveAttribute('data-sight-sampled-tick', String(sampledTick));
  await expect(status).toHaveAttribute('data-hearing-samples', String(sampledCount));
  await expectNoDisclosure(page, reports);
  await canvas.screenshot({ path: test.info().outputPath('quiet-reference-footsteps.png') });

  await mode.selectOption('off');
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expect(status).toHaveAttribute('data-estimate-samples', '0');

  const layout = page.getByRole('combobox', { name: 'Listening conditions' });
  await layout.selectOption('rain');
  await expect(page.getByText('Listening Yard · Heavy rain')).toBeVisible();
  await page.getByText('Perception', { exact: true }).click();
  await expect(modality).toHaveValue('sight', { timeout: 45_000 });
  await modality.selectOption('hearing');
  await mode.selectOption('group');
  await expect(status).toHaveAttribute('data-sight-status', 'ready', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-estimate-kind', 'hearing');
  const rainHearingSamples = await numericAttribute(status, 'data-hearing-samples');
  expect(rainHearingSamples).toBeGreaterThanOrEqual(8);
  expect(rainHearingSamples).toBeLessThan(quietHearingSamples);
  await expectNoDisclosure(page, reports);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(modality).toBeVisible();
  await expect(mode).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Show footstep reports' })).toBeVisible();
  await page.getByRole('link', { name: 'Restart Listening Yard' }).click();
  await page.getByText('Perception', { exact: true }).click();
  await expect(mode).toHaveValue('off', { timeout: 45_000 });
  await expect(modality).toHaveValue('sight');
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expectNoDisclosure(page, reports);

  expect(errors).toEqual([]);
});

test('switches clash, footstep and sight coverage without creating or changing a heard report', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });
  await page.goto('/?mode=command&arena=listening-yard&listening-source=clashes&renderer=webgl');

  const modality = page.getByRole('combobox', { name: 'Estimate modality' });
  const mode = page.getByRole('combobox', { name: 'Estimated overlay mode' });
  const status = page.locator('.shieldwall-battlefield__sight-status');
  const reports = page.getByRole('region', { name: 'Heard sounds' });
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const useModality = async (label: string, tick: number) => {
    await modality.selectOption({ label });
    await expect(status).toHaveAttribute('data-sight-sampled-tick', String(tick), {
      timeout: 45_000,
    });
    await expect(status).toHaveAttribute('data-sight-status', 'ready');
    await expect(status).toHaveAttribute('data-sight-observers', '1');
    await expect(status).toHaveAttribute('data-sight-meshes', '1');
    await expect.poll(() => numericAttribute(status, 'data-estimate-samples')).toBeGreaterThan(0);
  };

  await expect(page.getByText('Listening Yard · Melee clashes · Quiet ground')).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-listener', { timeout: 45_000 });
  await page.getByLabel('Inspect warrior').selectOption('reed-listener-1');
  await page.getByText('Perception', { exact: true }).click();
  await expect(mode).toHaveValue('off');
  await mode.selectOption('warrior');

  await useModality('Reference melee clash', 0);
  await expect(page.getByRole('region', { name: /Estimated reference melee clash/ })).toContainText(
    '1.2 m above ground',
  );
  await expect(status).toHaveAttribute('data-estimate-sound-class', 'melee-clash');
  const quietSamples = await numericAttribute(status, 'data-hearing-samples');
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(status).toHaveAttribute('data-sight-sampled-tick', '0');
  await expect(status).toHaveAttribute('data-hearing-samples', String(quietSamples));
  await expectNoDisclosure(page, reports);
  await canvas.screenshot({ path: test.info().outputPath('quiet-reference-melee-clash.png') });

  await useModality('Reference footsteps', 0);
  await expect(status).toHaveAttribute('data-estimate-sound-class', 'footsteps');
  await useModality('Sight', 0);
  await expect(status).toHaveAttribute('data-estimate-kind', 'sight');
  await expect(status).toHaveAttribute('data-hearing-samples', '0');
  await expectNoDisclosure(page, reports);

  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(metric(page, 'Battle tick')).toHaveText('11');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(reports).toHaveAttribute('data-heard-report-count', '1');
  const report = reports.getByRole('listitem');
  await expect(report).toContainText('Melee clash · South');
  await expect(report).toHaveAttribute('data-heard-observed-tick', '11');
  await useModality('Reference melee clash', 11);
  await mode.selectOption('off');
  await expect(status).toHaveAttribute('data-sight-meshes', '0');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '1');
  await expect(report).toHaveAttribute('data-heard-observed-tick', '11');
  await expect(metric(page, 'Battle tick')).toHaveText('11');
  await expect(metric(page, 'Visible enemies')).toHaveText('0');

  await page.getByRole('combobox', { name: 'Listening conditions' }).selectOption('rain');
  await expect(page.getByText('Listening Yard · Melee clashes · Heavy rain')).toBeVisible();
  await page.getByText('Perception', { exact: true }).click();
  await expect(modality).toHaveValue('sight');
  await expect(mode).toHaveValue('off');
  await mode.selectOption('group');
  await useModality('Reference melee clash', 0);
  expect(await numericAttribute(status, 'data-hearing-samples')).toBeLessThan(quietSamples);
  await expectNoDisclosure(page, reports);
  await canvas.screenshot({ path: test.info().outputPath('rain-reference-melee-clash.png') });

  expect(errors).toEqual([]);
});
