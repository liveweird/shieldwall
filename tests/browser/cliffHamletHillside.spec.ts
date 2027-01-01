import { expect, test, type Page } from '@playwright/test';

const ready = { timeout: 60_000 };

test.describe.configure({ timeout: 150_000 });
test.use({ viewport: { width: 1366, height: 768 } });

function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

for (const { route, label, side } of [
  { route: 'switchback', label: 'Take the switchback', side: -1 },
  { route: 'screened', label: 'Take the screened climb', side: 1 },
]) {
  test(`takes the same six-file line to the hilltop via the ${route} route`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?mode=command&arena=cliff-hamlet-hillside&renderer=webgl');
    await expect(page.getByText('Cliff Hamlet Hillside', { exact: true })).toBeVisible(ready);
    await expect(page.getByLabel('Selected group')).toHaveValue('reed-wall', ready);
    await expect(page.locator('[data-arena-art="cliff-hamlet-hillside"]')).toBeVisible(ready);
    await expect(detail(page, 'Preferred formation')).toContainText('6 files');

    const control = (name: string) => page.getByRole('button', { name, exact: true });
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (route === 'switchback') {
      await control('Overlook').click();
      await canvas.screenshot({ path: info.outputPath('hamlet-hillside-opening.png') });
    }
    const lifecycle = page.getByRole('region', { name: 'Command lifecycle' });
    await expect(control(label)).toBeInViewport({ ratio: 0.8, timeout: 5_000 });
    await control(label).click();
    await expect(lifecycle.getByText('accepted', { exact: true })).toHaveCount(1, ready);
    await control('4×').click();
    await expect(lifecycle.getByText('executed', { exact: true })).toHaveCount(1, ready);
    const position = detail(page, 'Group position');
    await expect
      .poll(async () => {
        const coords = (await position.textContent())?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
        if (!coords) return false;
        return side * Number(coords[1]) > 2 && Math.abs(Number(coords[2])) < 4;
      }, ready)
      .toBe(true);
    await control('Pause').click();
    await expect(control('Pause')).toHaveAttribute('aria-pressed', 'true');

    await control('Overlook').click();
    await canvas.screenshot({ path: info.outputPath(`hamlet-hillside-${route}-overlook.png`) });
    await page.getByLabel('Inspect warrior').selectOption('reed-wall-1');
    await control('Close inspection').click();
    await canvas.screenshot({ path: info.outputPath(`hamlet-hillside-${route}-close.png`) });

    await control('4×').click();
    await expect(position).toContainText('X 0.00, Z 10.00 m', ready);
    await expect(detail(page, 'Movement')).toHaveText('arrived', ready);
    await expect(detail(page, 'Preferred formation')).toContainText('6 files');
    expect(errors).toEqual([]);
  });
}
