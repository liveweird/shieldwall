import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type {
  SandboxConditions,
  SandboxConfiguration,
} from '../../packages/contracts/src/index.js';
import type { RenderQualificationSnapshot } from '../../src/battlefield/renderDiagnostics.js';
import { trackWarriorMeshResources } from './warriorMeshes';

const conditions = [
  'daylight',
  'heavy-rain',
  'moonlight',
] as const satisfies readonly SandboxConditions[];
const baselineSetup = new URL(
  '../../docs/development/benchmarks/m4-full-field-setup.json',
  import.meta.url,
);
const representative = 'reed-spearmen-3';
const ready = { timeout: 60_000 };
const metric = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).locator('..').locator('strong');

type QualificationHost = {
  reset?: () => void;
  snapshot?: () => RenderQualificationSnapshot;
};

async function shadowActivity(page: Page) {
  return page.evaluate(() =>
    (
      window as Window & { __shieldwallRenderQualification?: QualificationHost }
    ).__shieldwallRenderQualification?.snapshot?.(),
  );
}

async function sampleSettledShadowMap(page: Page) {
  await page.evaluate(() => {
    (
      window as Window & { __shieldwallRenderQualification?: QualificationHost }
    ).__shieldwallRenderQualification?.reset?.();
  });
  await expect
    .poll(async () => (await shadowActivity(page))?.timings.render.count ?? 0, ready)
    .toBeGreaterThanOrEqual(3);
  const sample = (await shadowActivity(page))!;
  expect(sample.shadowMapRenders).toBe(0);
  return {
    renders: sample.timings.render.count,
    refreshes: sample.shadowMapRenders,
    registeredCasters: sample.sceneCounts.shadowCasters,
  };
}

async function sceneShadows(page: Page) {
  return page.evaluate(async (entityId) => {
    const source = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname.endsWith('/@babylonjs_core.js'))?.name;
    if (!source) return null;
    const { EngineStore, Ray, Vector3 } = (await import(
      source
    )) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    if (!scene) return null;
    const map = scene.lights
      .map((light) => light.getShadowGenerator()?.getShadowMap())
      .find(Boolean);
    if (!map?.renderList) return null;
    const casters = map.renderList.filter(
      (mesh) =>
        mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 && mesh.getTotalVertices() > 0,
    );
    const bodyNames = casters
      .filter((mesh) => mesh.skeleton && mesh.name.endsWith('-Body'))
      .map(({ name }) => name)
      .sort();
    const ground = scene.getMeshByName('heightfield-ground');
    const footing = scene.getTransformNodeByName(`figure-${entityId}`)?.getAbsolutePosition();
    const contact =
      footing && ground
        ? scene.pickWithRay(
            new Ray(footing.add(new Vector3(0, 2, 0)), Vector3.Down()),
            (mesh) => mesh === ground,
          )?.pickedPoint
        : undefined;
    return {
      enabledCasters: casters.length,
      reedBodies: bodyNames.filter((name) => name.startsWith('own-reed-')),
      hillBodies: bodyNames.filter((name) => name.startsWith('contact-hill-')),
      hillFigures: scene.transformNodes.filter(({ name }) => name.startsWith('figure-hill-'))
        .length,
      gateBoards: casters.filter(({ name }) => name.startsWith('gate-board-')).length,
      vegetation: casters.map(({ name }) => name).filter((name) => name === 'scrub-cluster'),
      groundReceivesShadows: ground?.receiveShadows ?? false,
      footingOffsetMeters: footing && contact ? Math.abs(footing.y - contact.y) : null,
    };
  }, representative);
}

const forceSize = { spearmen: 6, axemen: 2, bowmen: 4 };

for (const condition of conditions) {
  test(`keeps observed Timber Gate shadows stable under ${condition}`, async ({ page }, info) => {
    test.setTimeout(150_000);
    const base = JSON.parse(await readFile(baselineSetup, 'utf8')) as SandboxConfiguration;
    const setup: SandboxConfiguration = {
      ...base,
      name: 'Timber Gate shadow conditions',
      arenaId: 'timber-gate',
      conditions: condition,
      forces: {
        reed: { ...base.forces.reed, ...forceSize },
        hill: { ...base.forces.hill, ...forceSize },
      },
    };
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await trackWarriorMeshResources(page);
    await page.addInitScript(() => {
      (
        window as Window & { __shieldwallRenderQualification?: QualificationHost }
      ).__shieldwallRenderQualification = {};
    });

    await page.goto('/?mode=setup&renderer=webgl');
    await page.getByLabel('Import setup JSON').setInputFiles({
      name: 'timber-gate-shadows.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(setup)),
    });
    await expect(
      page.getByText('Loaded Timber Gate shadow conditions.', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Play battle' }).click();
    await expect(page).toHaveURL(/mode=command&arena=custom&renderer=webgl/);
    await expect(metric(page, 'Battle tick')).toHaveText('0', ready);
    await expect(metric(page, 'Requested rate')).toHaveText('0×');
    const visibleEnemyMetric = metric(page, 'Visible enemies');
    const visual = page.locator('[data-fallen-warriors]');
    const canvas = page.getByLabel('Tactical battlefield', { exact: true });
    if (condition === 'moonlight') {
      await expect(visual).toHaveAttribute('data-moonlit', 'true', ready);
      await expect(visibleEnemyMetric).toHaveText('0');
      await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
      await expect(visual).toHaveAttribute('data-enemy-shadow-casters', '0');
    } else {
      await expect(visual).toHaveAttribute('data-moonlit', 'false', ready);
      await expect(visibleEnemyMetric).toHaveText(/^[1-9]\d*$/);
      await expect(visual).toHaveAttribute('data-gate-visibility', 'visible');
    }
    await expect(visual).toHaveAttribute(
      'data-rain-streaks',
      condition === 'heavy-rain' ? /^[1-9]\d*$/ : '0',
    );
    const visibleEnemies = Number(await visibleEnemyMetric.textContent());
    const expectedGate = (await visual.getAttribute('data-gate-visibility')) === 'visible' ? 8 : 0;

    const capture = async (detail: 'low' | 'high') => {
      await expect
        .poll(async () => {
          const snapshot = await sceneShadows(page);
          return (
            snapshot?.reedBodies.some((name) => name === `own-${representative}-${detail}-Body`) &&
            snapshot.reedBodies.length === 12 &&
            snapshot.hillBodies.length === visibleEnemies
          );
        }, ready)
        .toBe(true);
      const sample = (await sceneShadows(page))!;
      expect(sample.hillFigures).toBe(visibleEnemies);
      expect(sample.gateBoards).toBe(expectedGate);
      expect(sample.vegetation).toContain('scrub-cluster');
      expect(sample.groundReceivesShadows).toBe(true);
      expect(sample.footingOffsetMeters).not.toBeNull();
      expect(sample.footingOffsetMeters!).toBeLessThan(0.02);
      return { ...sample, cache: await sampleSettledShadowMap(page) };
    };

    await page.getByRole('button', { name: 'Overlook', exact: true }).click();
    await expect(visual).toHaveAttribute('data-high-detail-warriors', '0', ready);
    const overlook = await capture('low');
    if (condition !== 'moonlight') {
      await canvas.screenshot({ path: info.outputPath(`${condition}-overlook.png`) });
    }

    await page.getByLabel('Selected group').selectOption('reed-spearmen');
    await page.getByLabel('Inspect warrior').selectOption(representative);
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect(page.locator('[data-warrior-detail]')).toHaveAttribute(
      'data-warrior-detail',
      'high',
      ready,
    );
    const closeInspection = await capture('high');
    if (condition === 'moonlight') {
      await canvas.screenshot({ path: info.outputPath('moonlight-close-inspection.png') });
    }
    await expect(metric(page, 'Battle tick')).toHaveText('0');
    await expect(visibleEnemyMetric).toHaveText(String(visibleEnemies));
    expect(errors).toEqual([]);

    const evidence = { condition, visibleEnemies, overlook, closeInspection };
    console.log(JSON.stringify(evidence));
    await info.attach('shadow-casters', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
  });
}
