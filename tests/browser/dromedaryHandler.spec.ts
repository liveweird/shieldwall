import { expect, test, type Page } from './battlefieldTest.js';

const arena = '/?mode=command&arena=water-delivery&water-delivery-layout=wide&renderer=webgl';
const handler = 'cairo-water-handler';
const camel = 'cairo-water-camel';
const timeout = { timeout: 65_000 };
const handlerAsset = /^\/assets\/(?:green|red)-axe-dromedary(?:-low)?\.glb$/;
const variants = [
  { label: 'Green Axe', asset: 'green-axe-dromedary', url: arena },
  { label: 'Red Axe', asset: 'red-axe-dromedary', url: arena + '&water-delivery-handler=red' },
] as const;
const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const delivery = (page: Page) => page.getByRole('status', { name: 'Water delivery status' });
const animalPicker = (page: Page) => page.getByRole('combobox', { name: 'Inspect animal' });

test.use({ viewport: { width: 864, height: 620 } });
test.describe.configure({ timeout: 150_000 });

async function renderedTeam(page: Page) {
  return page.evaluate(
    async ({ handler, camel }) => {
      const source = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
      if (!source) return null;
      const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
      const scene = EngineStore.LastCreatedScene;
      if (!scene) return null;
      const visible = (mesh: import('@babylonjs/core').AbstractMesh) =>
        mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0;
      const figure = scene.getTransformNodeByName('figure-' + handler);
      const animal = scene.getTransformNodeByName('animal-' + camel);
      const equipment = figure?.getChildMeshes().filter(visible) ?? [];
      const body = equipment.find((mesh) => mesh.name.endsWith('-Body'));
      const lead = scene.getMeshByName('dromedary-lead-' + handler);
      const tail = scene.getMeshByName('dromedary-lead-tail-' + handler);
      const leadVisible = !!lead && visible(lead);
      const leadVertices = leadVisible ? lead.getVerticesData('position') : null;
      const grip = body
        ? scene.getTransformNodeByName(body.name.replace(/-Body$/, '-Hand.L'))
        : null;
      const hand = grip?.computeWorldMatrix(true).getTranslation();
      const gripError =
        hand && leadVertices && leadVertices.length >= 12
          ? Math.hypot(
              (leadVertices[0] + leadVertices[3] + leadVertices[6] + leadVertices[9]) / 4 - hand.x,
              (leadVertices[1] + leadVertices[4] + leadVertices[7] + leadVertices[10]) / 4 - hand.y,
              (leadVertices[2] + leadVertices[5] + leadVertices[8] + leadVertices[11]) / 4 - hand.z,
            )
          : null;
      const packs = animal?.getChildMeshes().filter(visible) ?? [];
      return {
        body: body?.name,
        bodyVertices: body?.getTotalVertices() ?? 0,
        axe: equipment.some((mesh) => mesh.name.endsWith('-Axe')),
        bow: equipment.some((mesh) => /(?:-Bow|^stowed-self-bow)$/.test(mesh.name)),
        shield: equipment.some((mesh) => mesh.name.endsWith('-Shield')),
        lead: leadVisible,
        tail: !!tail && visible(tail),
        leadPickable: leadVisible && lead.isPickable,
        gripError,
        renderedLeadCount: scene.meshes.filter(
          (mesh) => mesh.name === 'dromedary-lead-' + handler && visible(mesh),
        ).length,
        pack: packs.find((mesh) => mesh.name.endsWith('-DromedaryWater'))?.name,
      };
    },
    { handler, camel },
  );
}

async function expectHandler(page: Page, detail: 'high' | 'low') {
  await expect
    .poll(() => renderedTeam(page), timeout)
    .toMatchObject({
      body: `own-${handler}-${detail}-Body`,
      axe: true,
      bow: false,
      shield: false,
    });
}

for (const { label, asset, url } of variants) {
  test(`animates the ${label} handler from loading through unloading`, async ({ page }) => {
    test.setTimeout(260_000);
    const responses = new Map<string, number>();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;
      if (handlerAsset.test(path)) responses.set(path, response.status());
    });

    await page.goto(url);
    await animalPicker(page).selectOption(camel, timeout);
    await expectHandler(page, 'high');
    const high = await renderedTeam(page);
    expect(responses.get(`/assets/${asset}.glb`)).toBe(200);
    await expect(delivery(page)).toHaveAttribute('data-camel-posture', 'standing', timeout);
    await expect(delivery(page)).toHaveAttribute('data-camel-loaded', 'false', timeout);
    await expect
      .poll(() => renderedTeam(page), timeout)
      .toMatchObject({ lead: true, tail: true, renderedLeadCount: 1 });

    await control(page, '1×').click();
    await expect(delivery(page)).toHaveAttribute('data-camel-loaded', 'true', timeout);
    await control(page, 'Pause').click();
    await animalPicker(page).selectOption(camel, timeout);
    await expect
      .poll(() => renderedTeam(page), timeout)
      .toMatchObject({
        lead: true,
        tail: true,
        renderedLeadCount: 1,
        leadPickable: false,
        pack: `dromedary-${camel}-high-DromedaryWater`,
      });
    await expect
      .poll(async () => (await renderedTeam(page))?.gripError ?? Infinity, timeout)
      .toBeLessThan(0.01);

    await control(page, 'Overlook').click();
    await expectHandler(page, 'low');
    expect(responses.get(`/assets/${asset}-low.glb`)).toBe(200);
    const low = await renderedTeam(page);
    expect(low!.bodyVertices).toBeLessThan(high!.bodyVertices);
    await expect
      .poll(async () => (await renderedTeam(page))?.gripError ?? Infinity, timeout)
      .toBeLessThan(0.01);
    await expect
      .poll(() => renderedTeam(page), timeout)
      .toMatchObject({
        lead: true,
        renderedLeadCount: 1,
        pack: `dromedary-${camel}-low-DromedaryWater`,
      });

    await control(page, '4×').click();
    await expect(delivery(page)).toHaveAttribute('data-ground-pack-location', 'destination', {
      timeout: 115_000,
    });
    await control(page, 'Pause').click();
    await animalPicker(page).selectOption(camel, timeout);
    await expectHandler(page, 'high');
    await expect
      .poll(() => renderedTeam(page), timeout)
      .toMatchObject({ lead: false, tail: false, renderedLeadCount: 0 });
    expect([...responses.keys()].sort()).toEqual([
      `/assets/${asset}-low.glb`,
      `/assets/${asset}.glb`,
    ]);
    expect(errors).toEqual([]);

    if (asset === 'red-axe-dromedary') {
      await page.getByRole('combobox', { name: 'Delivery layout' }).selectOption('occupied');
      await expect(page).toHaveURL(
        (url) =>
          url.searchParams.get('water-delivery-layout') === 'occupied' &&
          url.searchParams.get('water-delivery-handler') === 'red',
      );
    }
  });

  test(`uses the existing handler when the ${label} asset is unavailable`, async ({ page }) => {
    test.setTimeout(150_000);
    const failed = new Set<string>();
    await page.route(
      (url) => handlerAsset.test(url.pathname),
      async (route) => {
        failed.add(new URL(route.request().url()).pathname);
        await route.fulfill({ status: 404 });
      },
    );

    await page.goto(url);
    await animalPicker(page).selectOption(camel, timeout);
    await expect.poll(() => failed.has(`/assets/${asset}.glb`), timeout).toBe(true);
    await expect
      .poll(async () => (await renderedTeam(page))?.bodyVertices, timeout)
      .toBeGreaterThan(0);
    await control(page, '2×').click();
    await expect(delivery(page)).toHaveAttribute('data-camel-loaded', 'true', timeout);
    await control(page, 'Pause').click();
    await animalPicker(page).selectOption(camel, timeout);
    await expect
      .poll(() => renderedTeam(page), timeout)
      .toMatchObject({
        axe: false,
        bow: true,
        lead: false,
        tail: false,
        renderedLeadCount: 0,
        pack: `dromedary-${camel}-high-DromedaryWater`,
      });
  });
}

test('ignores the Red Axe option in Dromedary Yard', async ({ page }) => {
  test.setTimeout(120_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (handlerAsset.test(path)) requests.push(path);
  });
  const yardCamel = 'yard-dromedary';
  await page.goto(
    '/?mode=command&arena=dromedary&dromedary-layout=wide&renderer=webgl&water-delivery-handler=red',
  );
  await animalPicker(page).selectOption(yardCamel, timeout);
  const animalStatus = page.getByRole('status', { name: 'Observed animal status' });
  await expect(animalStatus).toHaveAttribute('data-animal-entity-id', yardCamel, timeout);
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          const source = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
          if (!source) return null;
          const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
          const scene = EngineStore.LastCreatedScene;
          if (!scene?.getMeshByName('dromedary-yard-dromedary-high-DromedaryBody')) return null;
          return scene.meshes.some(
            (mesh) => mesh.name.startsWith('dromedary-lead-') && mesh.isEnabled(),
          );
        }),
      timeout,
    )
    .toBe(false);
  expect(requests).toEqual([]);
});
