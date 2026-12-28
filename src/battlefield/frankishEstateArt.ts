import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';
import type { ArenaObstacle } from '../../packages/contracts/src/index.js';

export const FRANKISH_ESTATE_OBSTACLE_IDS = new Set([
  'estate-hall',
  'estate-barn',
  'estate-storehouse',
]);

export function isFrankishEstateObstacle(
  scenarioId: string | undefined,
  obstacleId: string,
): boolean {
  return scenarioId === 'frankish-estate' && FRANKISH_ESTATE_OBSTACLE_IDS.has(obstacleId);
}

function estateMaterial(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.025, 0.022, 0.018);
  value.roughness = 0.96;
  return value;
}

function decorate(
  mesh: Mesh,
  root: TransformNode,
  material: StandardMaterial,
  shadows: ShadowGenerator,
): Mesh {
  mesh.parent = root;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  shadows.addShadowCaster(mesh, false);
  return mesh;
}

/** Observation-derived Carolingian estate silhouettes; decoration never changes gameplay bounds. */
export function createFrankishEstateArt(
  scene: Scene,
  root: TransformNode,
  obstacles: readonly ArenaObstacle[],
  shadows: ShadowGenerator,
): readonly Mesh[] {
  const plaster = estateMaterial(scene, 'estate-warm-plaster', new Color3(0.66, 0.57, 0.4));
  const timber = estateMaterial(scene, 'estate-hewn-timber', new Color3(0.27, 0.16, 0.075));
  const thatch = estateMaterial(scene, 'estate-dry-thatch', new Color3(0.48, 0.35, 0.16));
  const meshes: Mesh[] = [];

  for (const obstacle of obstacles) {
    if (!FRANKISH_ESTATE_OBSTACLE_IDS.has(obstacle.obstacleId)) continue;
    const { boundsMeters } = obstacle;
    const width = boundsMeters.maxX - boundsMeters.minX;
    const depth = boundsMeters.maxZ - boundsMeters.minZ;
    const centerX = (boundsMeters.minX + boundsMeters.maxX) / 2;
    const centerZ = (boundsMeters.minZ + boundsMeters.maxZ) / 2;
    const base = obstacle.baseElevationMeters ?? 0;
    const roofRise = obstacle.heightMeters * 0.34;
    const eaveY = base + obstacle.heightMeters - roofRise;

    const body = MeshBuilder.CreateBox(
      `obstacle-${obstacle.obstacleId}`,
      { width, depth, height: obstacle.heightMeters },
      scene,
    );
    body.position.set(centerX, base + obstacle.heightMeters / 2, centerZ);
    body.parent = root;
    body.material = plaster;
    body.isPickable = true;
    body.checkCollisions = true;
    body.receiveShadows = true;
    shadows.addShadowCaster(body, false);
    meshes.push(body);

    const longAlongX = width >= depth;
    const span = longAlongX ? width : depth;
    const cross = longAlongX ? depth : width;
    const slopeLength = Math.hypot(cross / 2, roofRise);
    const slope = Math.atan2(roofRise, cross / 2);
    for (const side of [-1, 1]) {
      const roof = decorate(
        MeshBuilder.CreateBox(
          `estate-thatch-${obstacle.obstacleId}-${side}`,
          {
            width: longAlongX ? span * 1.06 : slopeLength * 1.06,
            depth: longAlongX ? slopeLength * 1.06 : span * 1.06,
            height: 0.16,
          },
          scene,
        ),
        root,
        thatch,
        shadows,
      );
      roof.position.set(
        centerX + (longAlongX ? 0 : (side * cross) / 4),
        eaveY + roofRise / 2,
        centerZ + (longAlongX ? (side * cross) / 4 : 0),
      );
      if (longAlongX) roof.rotation.x = side * slope;
      else roof.rotation.z = side * -slope;
      meshes.push(roof);
    }

    const beamThickness = Math.min(0.18, Math.max(0.11, Math.min(width, depth) * 0.035));
    for (const side of [-1, 1]) {
      const facadeZ = centerZ + side * (depth / 2 + 0.012);
      for (const x of [
        boundsMeters.minX + width * 0.12,
        centerX,
        boundsMeters.maxX - width * 0.12,
      ]) {
        const beam = decorate(
          MeshBuilder.CreateBox(
            `estate-post-${obstacle.obstacleId}-${side}-${x}`,
            { width: beamThickness, height: eaveY - base, depth: beamThickness },
            scene,
          ),
          root,
          timber,
          shadows,
        );
        beam.position.set(x, base + (eaveY - base) / 2, facadeZ);
        meshes.push(beam);
      }
      const rail = decorate(
        MeshBuilder.CreateBox(
          `estate-rail-${obstacle.obstacleId}-${side}`,
          { width, height: beamThickness, depth: beamThickness },
          scene,
        ),
        root,
        timber,
        shadows,
      );
      rail.position.set(centerX, base + (eaveY - base) * 0.62, facadeZ);
      meshes.push(rail);
    }
  }
  return meshes;
}
