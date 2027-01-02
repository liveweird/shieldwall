import { writeFile } from 'node:fs/promises';
import { advanceBattleToTick, installBattleClockCheckpoint } from './battleClock.js';
import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 60_000 };
const lighting = ['day', 'dusk', 'night'] as const;

type PixelProbe = {
  x: number;
  y: number;
  surface: 'ground' | 'warrior' | 'beyond';
};

async function collectProbes(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { ArcRotateCamera, EngineStore, PointLight, Vector3 } = (await import(
      source
    )) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const canvas = scene?.getEngine().getRenderingCanvas();
    const camera = scene?.activeCamera;
    if (!scene || !canvas || !(camera instanceof ArcRotateCamera)) return null;

    // The usual close camera can place the gate between the camera and the lit ground.
    // Look down over the gate to see both fires and the front of the fitted rank.
    camera.setTarget(new Vector3(0, 0.2, 4.5));
    camera.setPosition(new Vector3(0, 8, -2));
    await new Promise<void>((resolve) => scene.onAfterRenderObservable.addOnce(() => resolve()));
    const { width, height } = canvas.getBoundingClientRect();
    const lights = scene.lights.filter(
      (light): light is InstanceType<typeof PointLight> =>
        light instanceof PointLight && light.name.startsWith('observed-fire-light-'),
    );
    const fittedMeshes = new Set(
      scene.transformNodes
        .filter(({ name }) => name.startsWith('figure-reed-crossing-'))
        .flatMap((node) => node.getChildMeshes())
        .filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0),
    );
    if (lights.length !== 2 || fittedMeshes.size === 0) return null;
    const probes: PixelProbe[] = [];
    for (let row = 10; row < 54; row += 1) {
      for (let column = 8; column < 72; column += 1) {
        const x = (column + 0.5) / 80;
        const y = (row + 0.5) / 60;
        const sample = scene.pick(
          x * width,
          y * height,
          (mesh) =>
            fittedMeshes.has(mesh) ||
            (mesh.isPickable && mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0),
        );
        if (!sample?.pickedPoint || !sample.pickedMesh) continue;
        const distanceMargins = lights.map(
          (light) => sample.pickedPoint!.subtract(light.position).length() - light.range,
        );
        const overlaps = distanceMargins.every((margin) => margin < -0.5);
        const beyond = distanceMargins.every((margin) => margin > 0.5);
        if (sample.pickedMesh.name === 'heightfield-ground') {
          if (overlaps) probes.push({ x, y, surface: 'ground' });
          else if (beyond) probes.push({ x, y, surface: 'beyond' });
        } else if (overlaps && fittedMeshes.has(sample.pickedMesh)) {
          probes.push({ x, y, surface: 'warrior' });
        }
      }
    }
    return {
      probes,
      levels: lights.map(({ intensity }) => intensity),
      shadowLights: scene.lights
        .filter((light) => light.getShadowGenerator())
        .map(({ name }) => name),
      localShadowMaps: lights.map((light) => {
        const map = light.getShadowGenerator()?.getShadowMap();
        return { cube: map?.isCube, casters: map?.renderList?.map(({ name }) => name) };
      }),
    };
  });
}

async function measureFireLighting(page: Page, probes: PixelProbe[]) {
  return page.evaluate(async (samples) => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) throw new Error('Missing Babylon resource');
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const canvas = scene?.getEngine().getRenderingCanvas();
    if (!scene || !canvas) throw new Error('Missing tactical canvas');
    const lights = scene.lights.filter(({ name }) => name.startsWith('observed-fire-light-'));
    if (lights.length !== 2) throw new Error('Fire lights changed while paused');
    const original = lights.map(({ intensity }) => intensity);
    const captureCanvas = new OffscreenCanvas(canvas.width, canvas.height);
    const copy = captureCanvas.getContext('2d')!;

    function setLevels(levels: number[]) {
      lights.forEach((light, index) => {
        light.intensity = levels[index];
      });
    }

    function capture(levels: number[], save = false) {
      setLevels(levels);
      return new Promise<{ image: ImageData; png?: string }>((resolve) => {
        scene!.onAfterRenderObservable.addOnce(() => {
          copy.drawImage(canvas!, 0, 0);
          const image = copy.getImageData(0, 0, captureCanvas.width, captureCanvas.height);
          resolve({
            image,
            ...(save ? { png: canvas!.toDataURL('image/png').split(',')[1] } : {}),
          });
        });
      });
    }

    function compare(light: ImageData, control: ImageData) {
      const counts = {
        ground: { probes: 0, warm: 0 },
        warrior: { probes: 0, warm: 0 },
        beyond: { probes: 0, warm: 0 },
      };
      for (const { x, y, surface } of samples) {
        const start =
          (Math.floor(y * light.height) * light.width + Math.floor(x * light.width)) * 4;
        const red = light.data[start] - control.data[start];
        const blue = light.data[start + 2] - control.data[start + 2];
        counts[surface].probes += 1;
        if (red >= 5 && red - blue >= 3) counts[surface].warm += 1;
      }
      return counts;
    }

    try {
      const lit = await capture(original, true);
      const dark = await capture([0, 0], true);
      const first = await capture([original[0], 0]);
      const second = await capture([0, original[1]]);
      return {
        litPng: lit.png!,
        controlPng: dark.png!,
        combined: compare(lit.image, dark.image),
        individual: [compare(first.image, dark.image), compare(second.image, dark.image)],
      };
    } finally {
      setLevels(original);
    }
  }, probes);
}

test.describe.configure({ timeout: 300_000 });

for (const preset of lighting) {
  test(`lights terrain and fitted figures from both observed fires at ${preset}`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/?mode=command&arena=fire-lighting&light=${preset}&renderer=webgl`);
    await expect(page.getByRole('combobox', { name: 'Ambient light' })).toHaveValue(preset);
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    const visual = page.locator('[data-fire-effects]');
    await expect(visual).toHaveAttribute('data-fire-warm-lights', '2', ready);
    await expect(visual).toHaveAttribute('data-fire-flames', '2');
    if (preset === 'night') {
      await page.getByRole('button', { name: 'Overlook', exact: true }).click();
      await canvas.screenshot({ path: info.outputPath('timber-gate-moonlight-overlook.png') });
    }
    await page.getByLabel('Inspect warrior').selectOption('reed-crossing-2');
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(visual).toHaveAttribute('data-high-detail-warriors', /^[1-9]\d*$/, ready);
    await canvas.scrollIntoViewIfNeeded();
    let target: Awaited<ReturnType<typeof collectProbes>> = null;
    await expect
      .poll(async () => {
        target = await collectProbes(page);
        return target?.probes.filter(({ surface }) => surface === 'warrior').length ?? 0;
      }, ready)
      .toBeGreaterThan(0);
    const { probes, levels, shadowLights, localShadowMaps } = target!;
    expect(shadowLights.filter((name) => name !== 'battlefield-sun')).toHaveLength(2);
    expect(shadowLights).toContain('battlefield-sun');
    const expectedCasters = [
      ...Array.from({ length: 8 }, (_, index) => `gate-board-${index}`),
      'obstacle-western-stone-wall',
      'obstacle-eastern-stone-wall',
    ].sort();
    for (const map of localShadowMaps) {
      expect(map.cube).toBe(true);
      expect([...map.casters!].sort()).toEqual(expectedCasters);
    }
    expect(levels.every((level) => level > 0)).toBe(true);
    const { litPng, controlPng, combined, individual } = await measureFireLighting(page, probes);
    await writeFile(
      info.outputPath(`timber-gate-${preset}-lit.png`),
      Buffer.from(litPng, 'base64'),
    );
    await writeFile(
      info.outputPath(`timber-gate-${preset}-control.png`),
      Buffer.from(controlPng, 'base64'),
    );
    console.log(`${preset} firelight probes ${JSON.stringify(combined)}`);
    expect(combined.ground.warm).toBeGreaterThan(5);
    expect(combined.warrior.warm).toBeGreaterThan(30);
    // The projected ground probes near solid silhouettes can still sample a foreground pixel.
    expect(combined.beyond.probes).toBeGreaterThan(100);
    expect(combined.beyond.warm / combined.beyond.probes).toBeLessThan(0.01);
    individual.forEach((contribution, index) => {
      console.log(`${preset} fire ${index + 1} ${JSON.stringify(contribution)}`);
      expect(contribution.ground.warm).toBeGreaterThan(4);
      expect(contribution.warrior.warm).toBeGreaterThan(20);
    });
    await expect(visual).toHaveAttribute('data-fire-observed-tick', '0');
    await expect(visual).toHaveAttribute('data-fire-flames', '2');
    await expect(visual).toHaveAttribute('data-fire-warm-lights', '2');
    if (preset === 'night') {
      const display = page.getByText('Display & sound', { exact: true });
      await display.click();
      const reduced = page.getByRole('button', { name: 'Reduced effects', exact: true });
      await reduced.click();
      await expect(visual).toHaveAttribute('data-fire-warm-lights', '0');
      await expect(visual).toHaveAttribute('data-fire-flames', '2');
      await reduced.click();
      await expect(visual).toHaveAttribute('data-fire-warm-lights', '2');
      await display.click();
      await Promise.all([
        page.waitForURL(
          (url) =>
            url.searchParams.get('arena') === 'fire-lighting' &&
            url.searchParams.get('light') === 'dusk',
          {
            waitUntil: 'commit',
            timeout: ready.timeout,
          },
        ),
        page.getByRole('combobox', { name: 'Ambient light' }).selectOption('dusk'),
      ]);
      await expect(page.getByRole('combobox', { name: 'Ambient light' })).toHaveValue(
        'dusk',
        ready,
      );
      await expect(visual).toHaveAttribute('data-fire-observed-tick', '0', ready);
      await expect(visual).toHaveAttribute('data-fire-warm-lights', '2');
    }
    expect(errors).toEqual([]);
  });
}

test('blocks firelight behind the visible gate and retires its shadow casters on collapse', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installBattleClockCheckpoint(page);
  await page.goto('/?mode=command&arena=fire-lighting&light=night&renderer=webgl');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const visual = page.locator('[data-fire-effects]');
  await expect(visual).toHaveAttribute('data-fire-warm-lights', '2', ready);
  await canvas.scrollIntoViewIfNeeded();
  const comparison = await page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) throw new Error('Missing Babylon resource');
    const { ArcRotateCamera, EngineStore, PointLight, Ray, Vector3 } = (await import(
      source
    )) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene!;
    const canvas = scene.getEngine().getRenderingCanvas()!;
    const camera = scene.activeCamera;
    if (!(camera instanceof ArcRotateCamera)) throw new Error('Missing tactical camera');
    const lights = scene.lights.filter(
      (light): light is InstanceType<typeof PointLight> => light instanceof PointLight,
    );
    const gateLight = lights.find(({ position }) => position.x > 0);
    if (!gateLight || lights.length !== 2) throw new Error('Expected two observed flames');
    const map = gateLight.getShadowGenerator()?.getShadowMap();
    if (!map?.renderList) throw new Error('Missing gate light shadow map');
    const casters = [...map.renderList];
    const isGateBoard = ({ name }: { name: string }) => name.startsWith('gate-board-');
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')!;
    const { width, height } = canvas.getBoundingClientRect();
    const nextFrame = () =>
      new Promise<void>((resolve) => scene.onAfterRenderObservable.addOnce(() => resolve()));
    async function capture() {
      await nextFrame();
      return new Promise<ImageData>((resolve) => {
        scene.onAfterRenderObservable.addOnce(() => {
          copy.drawImage(canvas, 0, 0);
          resolve(copy.getImageData(0, 0, canvas.width, canvas.height));
        });
      });
    }

    camera.setTarget(new Vector3(1.7, 0, -1.6));
    camera.setPosition(new Vector3(0, 8, -9));
    await nextFrame();
    const sampleIndices: number[] = [];
    for (let row = 10; row < 54; row += 1) {
      for (let column = 8; column < 72; column += 1) {
        const x = (column + 0.5) / 80;
        const y = (row + 0.5) / 60;
        const sample = scene.pick(x * width, y * height);
        const ground = sample?.pickedPoint;
        if (
          sample?.pickedMesh?.name !== 'heightfield-ground' ||
          !ground ||
          ground.z > -1.65 ||
          ground.z < -3.1 ||
          ground.x < 0.85 ||
          ground.x > 2.8
        )
          continue;
        const fromLight = ground.subtract(gateLight.position);
        const distance = fromLight.length();
        if (distance + 0.5 >= gateLight.range) continue;
        const testedRay = new Ray(gateLight.position, fromLight.normalize(), distance - 0.08);
        if (!scene.pickWithRay(testedRay, isGateBoard)?.hit) continue;
        sampleIndices.push(
          (Math.floor(y * canvas.height) * canvas.width + Math.floor(x * canvas.width)) * 4,
        );
      }
    }

    const levels = lights.map(({ intensity }) => intensity);
    try {
      lights.forEach((light) => (light.intensity = 0));
      const dark = await capture();
      gateLight.intensity = levels[lights.indexOf(gateLight)];
      map.renderList = casters.filter((mesh) => !isGateBoard(mesh));
      map.resetRefreshCounter();
      const exposed = await capture();
      map.renderList = casters;
      map.resetRefreshCounter();
      const blocked = await capture();
      let warm = 0;
      let suppressed = 0;
      for (const index of sampleIndices) {
        const redGain = exposed.data[index] - dark.data[index];
        const blueGain = exposed.data[index + 2] - dark.data[index + 2];
        if (redGain < 5 || redGain - blueGain < 3) continue;
        warm += 1;
        if (blocked.data[index] - dark.data[index] <= redGain * 0.35) suppressed += 1;
      }
      let pausedLocalFaces = 0;
      const maps = lights.map((light) => light.getShadowGenerator()!.getShadowMap()!);
      const listeners = maps.map((texture) =>
        texture.onAfterRenderObservable.add(() => (pausedLocalFaces += 1)),
      );
      try {
        for (let frame = 0; frame < 5; frame += 1) await nextFrame();
      } finally {
        maps.forEach((texture, index) => texture.onAfterRenderObservable.remove(listeners[index]));
      }
      return { samples: sampleIndices.length, warm, suppressed, pausedLocalFaces };
    } finally {
      lights.forEach((light, index) => (light.intensity = levels[index]));
      map.renderList = casters;
    }
  });
  console.log(`gate obstruction probes ${JSON.stringify(comparison)}`);
  expect(comparison.warm).toBeGreaterThan(20);
  expect(comparison.suppressed / comparison.warm).toBeGreaterThan(0.8);
  expect(comparison.pausedLocalFaces).toBe(0);

  // The gate falls at tick 139 and one shadow-casting flame still burns at tick 150.
  await advanceBattleToTick(page, 150, '4×');
  await expect(page.locator('[data-structure-count]')).toHaveAttribute(
    'data-gate-status',
    'destroyed',
    ready,
  );
  await expect(visual).toHaveAttribute('data-fire-observed-tick', '150', ready);
  await expect(visual).toHaveAttribute('data-fire-warm-lights', '1');
  const survivingCasters = await page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) throw new Error('Missing Babylon resource');
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene!;
    await new Promise<void>((resolve) => scene.onAfterRenderObservable.addOnce(() => resolve()));
    return scene.lights
      .filter(({ name }) => name.startsWith('observed-fire-light-'))
      .map((light) =>
        light
          .getShadowGenerator()
          ?.getShadowMap()
          ?.renderList?.map(({ name }) => name)
          .sort(),
      );
  });
  expect(survivingCasters).toEqual([
    ['obstacle-eastern-stone-wall', 'obstacle-western-stone-wall'],
  ]);
  expect(errors).toEqual([]);
});
