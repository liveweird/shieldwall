import { expect, test, type Page } from '@playwright/test';

interface ArenaReference {
  readonly name: 'meadow' | 'ford' | 'timber';
  readonly url: string;
  readonly heading: string;
  readonly water: boolean;
  readonly artMeshes: number;
}

const references: readonly ArenaReference[] = [
  {
    name: 'meadow',
    url: '/?mode=command&arena=weather&weather=daylight&renderer=webgl',
    heading: 'Weather field · Stationary sight line',
    water: false,
    artMeshes: 2,
  },
  {
    name: 'ford',
    url: '/?mode=command&arena=ford&renderer=webgl',
    heading: 'Reedwater Ford · CPU skirmish',
    water: true,
    artMeshes: 5,
  },
  {
    name: 'timber',
    url: '/?mode=command&arena=structures&structures=wet&renderer=webgl',
    heading: 'Timber Gate · Saturated timber',
    water: false,
    artMeshes: 3,
  },
];

async function captureArena(page: Page, reference: ArenaReference): Promise<Buffer> {
  await page.goto(reference.url);
  await expect(page.getByText(reference.heading)).toBeVisible();
  const telemetry = page.locator(`[data-arena-art="${reference.name}"]`);
  await expect(telemetry).toBeVisible({ timeout: 45_000 });
  await expect(telemetry).toHaveAttribute('data-arena-art', reference.name);
  await expect
    .poll(async () => Number(await telemetry.getAttribute('data-terrain-ground-vertices')))
    .toBeGreaterThan(0);
  await expect(telemetry).toHaveAttribute(
    'data-terrain-vegetation-meshes',
    String(reference.artMeshes),
  );
  const waterTriangles = Number(await telemetry.getAttribute('data-terrain-water-triangles'));
  if (reference.water) expect(waterTriangles).toBeGreaterThan(0);
  else expect(waterTriangles).toBe(0);
  await page.getByRole('button', { name: 'Overlook' }).click();
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  await canvas.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  return canvas.screenshot({ path: test.info().outputPath(`${reference.name}-arena-art.png`) });
}

test('real Worker arenas retain three distinct original terrain treatments', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const captures: Buffer[] = [];
  for (const reference of references) captures.push(await captureArena(page, reference));

  expect(captures[0].equals(captures[1])).toBe(false);
  expect(captures[0].equals(captures[2])).toBe(false);
  expect(captures[1].equals(captures[2])).toBe(false);
  expect(errors).toEqual([]);
});
