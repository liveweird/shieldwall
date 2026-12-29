import { expect, test } from '@playwright/test';

const crossings = [
  { label: 'Prepare south line', group: 'reed-south-line', x: '4.5', z: '18' },
  { label: 'Prepare north line', group: 'reed-north-line', x: '-3.5', z: '-16' },
  { label: 'Prepare south followers', group: 'reed-south-followers', x: '7', z: '15' },
] as const;

test('prepares and exchanges three lines through the shifting traffic drill', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=command&arena=shifting-crossing&renderer=webgl');
  await page.getByRole('button', { name: 'Scenarios' }).click();
  await page.getByRole('link', { name: 'Shifting Traffic', exact: true }).click();
  await expect(page.getByText('Shifting Traffic · Bending ford')).toBeVisible();

  const orders = page.getByRole('region', { name: 'Shifting Traffic orders' });
  const selected = page.getByLabel('Selected group');
  const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  for (const { label, group, x, z } of crossings) {
    await orders.getByRole('button', { name: label }).click();
    await expect(selected).toHaveValue(group);
    await expect(page.getByLabel('Destination X')).toHaveValue(x);
    await expect(page.getByLabel('Destination Z')).toHaveValue(z);
    await page.getByRole('button', { name: 'Issue move' }).click();
  }
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByText('accepted', { exact: true }),
  ).toHaveCount(3);
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();

  const status = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  const position = page.getByText('Group position', { exact: true }).locator('..').locator('dd');
  for (const { group, x, z } of crossings) {
    await selected.selectOption(group);
    await expect(status).toHaveText('arrived', { timeout: 120_000 });
    await expect(position).toHaveText(`X ${Number(x).toFixed(2)}, Z ${Number(z).toFixed(2)} m`);
  }
  expect(errors).toEqual([]);
});

for (const mode of ['convoy', 'opposing-first'] as const) {
  test(`observes the ${mode} traffic policy in the battle Worker`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const probe = { entered: [] as string[], maximumInside: 0 };
      Object.assign(window, { shiftingProbe: probe });
      window.Worker = new Proxy(window.Worker, {
        construct(target, args) {
          const worker = new target(args[0], args[1]);
          worker.addEventListener('message', ({ data }) => {
            const observation = data?.payload?.observation;
            if (observation?.rulesetId !== 'l08-terrain-gates-v5') return;
            const inside = new Set(
              observation.ownEntities
                .filter(
                  ({ positionMeters }: { positionMeters: { z: number } }) =>
                    positionMeters.z > -4.5 && positionMeters.z < 2.5,
                )
                .map(({ entityId }: { entityId: string }) => entityId.replace(/-\d+$/, '')),
            );
            probe.maximumInside = Math.max(probe.maximumInside, inside.size);
            for (const id of inside)
              if (!probe.entered.includes(String(id))) probe.entered.push(String(id));
          });
          return worker;
        },
      });
    });
    await page.goto('/?mode=command&arena=shifting-traffic&renderer=webgl');
    const chooser = page.getByRole('combobox', { name: 'Passage drill' });
    await chooser.selectOption(mode);
    await expect(chooser).toHaveValue(mode);
    const orders = page.getByRole('region', { name: 'Shifting Traffic orders' });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const tick = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
    const issue = async (label: string) => {
      await orders.getByRole('button', { name: label }).click();
      await page.getByRole('button', { name: 'Issue move' }).click();
    };
    const [south, north, followers] = crossings;
    const second = mode === 'convoy' ? followers : north;
    const third = mode === 'convoy' ? north : followers;
    const advanceBriefly = async () => {
      const previousTick = await tick.textContent();
      await page.getByRole('button', { name: '1×', exact: true }).click();
      await expect(tick).not.toHaveText(previousTick ?? '');
      await pause.click();
      await expect(pause).toHaveAttribute('aria-pressed', 'true');
    };
    await issue(south.label);
    await advanceBriefly();
    await issue(second.label);
    await advanceBriefly();
    await issue(third.label);
    await page.getByRole('button', { name: '4×', exact: true }).click();

    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  shiftingProbe?: { entered: string[]; maximumInside: number };
                }
              ).shiftingProbe,
          ),
        { timeout: 120_000 },
      )
      .toEqual({
        entered: [south.group, second.group, third.group],
        maximumInside: mode === 'convoy' ? 2 : 1,
      });
    for (const { group } of crossings) {
      await page.getByLabel('Selected group').selectOption(group);
      await expect(
        page.getByText('Movement', { exact: true }).locator('..').locator('dd'),
      ).toHaveText('arrived', { timeout: 120_000 });
    }
    expect(errors).toEqual([]);
  });
}
