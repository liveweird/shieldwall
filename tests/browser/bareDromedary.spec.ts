import { expect, test, type Page } from './battlefieldTest.js';

const yardUrl = '/?mode=command&arena=dromedary&dromedary-layout=wide&renderer=webgl';
const deliveryUrl = '/?mode=command&arena=water-delivery&renderer=webgl';
const yardId = 'yard-dromedary';
const deliveryId = 'cairo-water-camel';
const assetTimeout = { timeout: 50_000 };
const dromedaryAssets = /^\/assets\/bare-dromedary(?:-low)?\.glb$/;

const animalStatus = (page: Page) => page.getByRole('status', { name: 'Observed animal status' });
const animalPicker = (page: Page) => page.getByRole('combobox', { name: 'Inspect animal' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.use({ viewport: { width: 864, height: 620 } });

async function renderedDromedary(page: Page, entityId: string) {
  return page.evaluate(async (id) => {
    const source = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    if (!scene) return null;

    const root = scene.getTransformNodeByName('animal-' + id);
    const meshes =
      root
        ?.getChildMeshes()
        .filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0) ?? [];
    const fitted = meshes.filter((mesh) => mesh.name.endsWith('-DromedaryBody'));
    const shadowCasters = new Set(
      scene.lights.flatMap((light) => light.getShadowGenerator()?.getShadowMap()?.renderList ?? []),
    );

    return {
      fitted: fitted.map((mesh) => mesh.name),
      visible: meshes.length,
      shadowCasters: meshes.filter((mesh) => shadowCasters.has(mesh)).length,
      fittedShadowCasters: [...shadowCasters].filter(
        (mesh) =>
          mesh.name.startsWith('dromedary-' + id + '-') && mesh.name.endsWith('-DromedaryBody'),
      ).length,
      pickable: meshes.filter((mesh) => mesh.isPickable).length,
      packs: meshes.filter((mesh) => mesh.name.includes('-water-pack-')).length,
      saddle: meshes.some((mesh) => mesh.name.endsWith('-pack-saddle')),
      jointPose: fitted[0]?.skeleton?.bones.flatMap((bone) => {
        if (!/^(Upper|Lower)\./.test(bone.name)) return [];
        const node = bone.getTransformNode();
        return node?.rotationQuaternion?.asArray() ?? node?.rotation.asArray() ?? [];
      }),
    };
  }, entityId);
}

async function expectFitted(page: Page, id: string, detail: 'high' | 'low') {
  await expect
    .poll(async () => renderedDromedary(page, id), assetTimeout)
    .toMatchObject({
      fitted: [`dromedary-${id}-${detail}-DromedaryBody`],
      fittedShadowCasters: 1,
      pickable: 0,
    });
}

test('switches bare dromedary detail while paused and removes the live rig outside sight', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const responses = new Map<string, number>();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (dromedaryAssets.test(path)) responses.set(path, response.status());
  });
  const status = animalStatus(page);
  const observation = page.getByRole('status', { name: 'Dromedary observation' });
  await page.goto(yardUrl);
  await expect(status).toHaveAttribute('data-animal-entity-id', yardId, assetTimeout);
  await button(page, 'Overlook').click();
  await expectFitted(page, yardId, 'low');

  const startTick = await status.getAttribute('data-animal-observed-tick');
  expect(startTick).not.toBeNull();
  await animalPicker(page).selectOption(yardId, assetTimeout);
  await expectFitted(page, yardId, 'high');
  await expect(status).toHaveAttribute('data-animal-observed-tick', startTick!);
  const standing = await renderedDromedary(page, yardId);
  expect(standing).toMatchObject({ visible: 1, shadowCasters: 1, packs: 0, saddle: false });
  expect(standing?.jointPose?.length).toBeGreaterThan(0);

  await button(page, 'Overlook').click();
  await expectFitted(page, yardId, 'low');
  await animalPicker(page).selectOption(yardId, assetTimeout);
  await expectFitted(page, yardId, 'high');
  expect(responses.get('/assets/bare-dromedary-low.glb')).toBe(200);
  expect(responses.get('/assets/bare-dromedary.glb')).toBe(200);

  await status.evaluate((output) => {
    const pause = [...document.querySelectorAll('button')].find(
      (control) => control.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const observer = new MutationObserver(() => {
      if (output.getAttribute('data-animal-gait') !== 'pace') return;
      if (Number(output.getAttribute('data-animal-gait-phase')) < 0.18) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(output, { attributes: true });
  });
  await button(page, '1×').click();
  await expect(button(page, 'Pause')).toHaveAttribute('aria-pressed', 'true', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-gait', 'pace');
  const paused = (await renderedDromedary(page, yardId))?.jointPose;
  expect(paused).toHaveLength(standing!.jointPose!.length);
  expect(paused).not.toEqual(standing?.jointPose);
  // The pause control can update while the worker's final sample is still in flight.
  await expect
    .poll(
      async () => {
        const tick = await status.getAttribute('data-animal-observed-tick');
        const pose = (await renderedDromedary(page, yardId))?.jointPose;
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 220)));
        const currentPose = (await renderedDromedary(page, yardId))?.jointPose;
        return (
          tick !== null &&
          tick === (await status.getAttribute('data-animal-observed-tick')) &&
          pose !== undefined &&
          JSON.stringify(pose) === JSON.stringify(currentPose)
        );
      },
      { timeout: 5000 },
    )
    .toBe(true);

  await button(page, 'Overlook').click();
  await button(page, '1×').click();
  await expect(observation).toHaveAttribute('data-dromedary-visibility', 'last-seen', assetTimeout);
  await button(page, 'Pause').click();
  await expect(animalPicker(page).locator(`option[value="${yardId}"]`)).toHaveCount(0);
  await expect
    .poll(async () => renderedDromedary(page, yardId), assetTimeout)
    .toMatchObject({ fitted: [], fittedShadowCasters: 0, visible: 0 });
  expect(errors).toEqual([]);
});

test('keeps the procedural dromedary when both detail files fail to load', async ({ page }) => {
  test.setTimeout(120_000);
  const failed = new Set<string>();
  await page.route(
    (url) => dromedaryAssets.test(url.pathname),
    async (route) => {
      await route.fulfill({ status: 404 });
      failed.add(new URL(route.request().url()).pathname);
    },
  );

  await page.goto(yardUrl);
  await expect(animalStatus(page)).toHaveAttribute('data-animal-entity-id', yardId, assetTimeout);
  await button(page, 'Overlook').click();
  await expect.poll(() => failed.has('/assets/bare-dromedary-low.glb'), assetTimeout).toBe(true);
  await animalPicker(page).selectOption(yardId, assetTimeout);
  await expect.poll(() => failed.has('/assets/bare-dromedary.glb'), assetTimeout).toBe(true);

  await expect
    .poll(async () => (await renderedDromedary(page, yardId))?.visible)
    .toBeGreaterThan(1);
  const stock = await renderedDromedary(page, yardId);
  expect(stock).toMatchObject({ fitted: [], shadowCasters: stock?.visible, pickable: 0 });
});

test('keeps the fitted body and separate saddle as the camel kneels and takes both water packs', async ({
  page,
}) => {
  test.setTimeout(140_000);
  await page.route(/\/assets\/dromedary-(?:harness|water)(?:-low)?\.glb$/, (route) =>
    route.fulfill({ status: 404 }),
  );
  const delivery = page.getByRole('status', { name: 'Water delivery status' });
  await page.goto(deliveryUrl);
  await animalPicker(page).selectOption(deliveryId, assetTimeout);
  await expectFitted(page, deliveryId, 'high');
  expect(await renderedDromedary(page, deliveryId)).toMatchObject({ packs: 0 });

  await button(page, '1×').click();
  await expect(delivery).toHaveAttribute('data-camel-posture', 'kneeling', assetTimeout);
  await expect
    .poll(async () => renderedDromedary(page, deliveryId), assetTimeout)
    .toMatchObject({ saddle: true, fitted: [`dromedary-${deliveryId}-high-DromedaryBody`] });
  await expect(delivery).toHaveAttribute('data-camel-loaded', 'true', assetTimeout);
  await expect
    .poll(async () => renderedDromedary(page, deliveryId), assetTimeout)
    .toMatchObject({
      saddle: true,
      packs: 2,
      fitted: [`dromedary-${deliveryId}-high-DromedaryBody`],
      fittedShadowCasters: 1,
    });
});
