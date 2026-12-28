import { expect, test } from '@playwright/test';

test('uses the real simulation worker for paused orders, accelerated ticks and validated intent', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&renderer=webgl');

  await expect(page.getByRole('heading', { name: 'Training grounds' })).toBeVisible();
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const activeIntent = page.getByText('Active intent', { exact: true }).locator('..').locator('dd');
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect(tick).toHaveText('0');
  await expect(
    page.getByText('Enemy contacts', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('12');
  await page.getByLabel('Selected group').selectOption('reed-line');
  await expect(activeIntent).toHaveText('Holding position');

  await page.getByLabel('Destination X').fill('8');
  await page.getByLabel('Destination Z').fill('2');
  await page.getByRole('button', { name: 'Issue move' }).click();
  const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
  await expect(lifecycle.getByText('accepted', { exact: true })).toBeVisible();
  await expect(activeIntent).toHaveText('Holding position');

  await page.getByLabel('Destination X').fill('10');
  await page.getByLabel('Destination Z').fill('3');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1);
  await page.waitForTimeout(150);
  await expect(tick).toHaveText('0');

  await page.getByRole('button', { name: '2×', exact: true }).click();
  await expect(page.getByRole('button', { name: '2×', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(lifecycle.getByText('executed', { exact: true })).toBeVisible();
  await expect(activeIntent).toContainText('X 10, Z 3');
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(0);

  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedTick = await tick.textContent();
  await page.waitForTimeout(150);
  await expect(tick).toHaveText(pausedTick!);

  await page.getByLabel('Destination X').fill('999');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await expect(lifecycle.getByText('rejected', { exact: true })).toBeVisible();
  await expect(lifecycle.getByText(/outside-arena/)).toBeVisible();
  await expect(activeIntent).toContainText('X 10, Z 3');
  await expect(tick).toHaveText(pausedTick!);
  expect(errors).toEqual([]);
});

test('forwards browser visibility events to the running worker and resumes without a tick burst', async ({
  page,
}) => {
  await page.goto('/?mode=command&renderer=webgl');
  const telemetry = page.getByRole('region', { name: 'Battle clock' });
  const tick = telemetry.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const clockStatus = telemetry
    .getByText('Clock status', { exact: true })
    .locator('..')
    .locator('strong');
  const rate = page.getByRole('button', { name: '4×', exact: true });
  await expect(rate).toBeEnabled();
  await rate.click();
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(0);

  // Headless Chromium can keep every tab visible. Exercise the DOM event and
  // actual worker messaging explicitly, independent of OS window activation.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(clockStatus).toHaveText('Suspended');
  const suspendedTick = Number(await tick.textContent());
  await page.waitForTimeout(1000);
  await expect(tick).toHaveText(String(suspendedTick));

  const resumedTick = await telemetry.evaluate((element) => {
    return new Promise<number>((resolve) => {
      function value(label: string) {
        return [...element.querySelectorAll('span')]
          .find((span) => span.textContent === label)
          ?.parentElement?.querySelector('strong')?.textContent;
      }
      const observer = new MutationObserver(() => {
        if (value('Clock status') === 'Active') {
          observer.disconnect();
          resolve(Number(value('Battle tick')));
        }
      });
      observer.observe(element, { childList: true, subtree: true, characterData: true });
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  });
  expect(resumedTick).toBeGreaterThanOrEqual(suspendedTick);
  expect(resumedTick - suspendedTick).toBeLessThanOrEqual(8);
  await expect(rate).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(suspendedTick);
});
