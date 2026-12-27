import assert from 'node:assert/strict';
import {
  DirectionalLight,
  Logger,
  NullEngine,
  Scene,
  ShadowGenerator,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { AnimalVisuals } from '../../src/battlefield/animalVisuals.js';

Logger.LogLevels = Logger.NoneLogLevel;
const engine = new NullEngine();
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
const sun = new DirectionalLight('rig-test-light', new Vector3(0, -1, 0), scene);
const shadows = new ShadowGenerator(256, sun);
const visuals = new AnimalVisuals(scene, shadows);
const cases = [];

try {
  for (const profileId of ['horse-v1', 'dog-v1'] as const) {
    const profile = animalProfile(profileId);
    const standing = { activity: 'resting', gait: 'stand', speedMetersPerSecond: 0 } as const;
    const down = { activity: 'incapacitated', gait: 'stand', speedMetersPerSecond: 0 } as const;
    const poses = [
      standing,
      { activity: 'roaming', gait: 'walk', speedMetersPerSecond: profile.gait.walkMetersPerSecond },
      { activity: 'roaming', gait: 'trot', speedMetersPerSecond: profile.gait.trotMetersPerSecond },
      { activity: 'fleeing', gait: 'trot', speedMetersPerSecond: profile.gait.trotMetersPerSecond },
      down,
    ] as const;
    let sweptRadius = 0;
    let lowestStandingPoint = Infinity;
    let lowestDownPoint = Infinity;
    let lowestMovingPoint = Infinity;
    let limitingMesh = '';
    const local = Vector3.Zero();
    const world = Vector3.Zero();
    for (const pose of poses) {
      for (let tick = 0; tick < 60; tick += 1) {
        const contact: AnimalContact = {
          entityId: 'rig-check',
          profileId,
          species: profile.species,
          body: profile.body,
          positionMeters: { x: 0, y: 0, z: 0 },
          facingRadians: 0,
          visibility: 'visible',
          observedTick: tick,
          ...pose,
        };
        visuals.update([contact]);
        for (const mesh of scene.meshes) {
          const transform = mesh.computeWorldMatrix(true);
          const vertices = mesh.getVerticesData(VertexBuffer.PositionKind);
          if (!vertices) continue;
          for (let vertex = 0; vertex < vertices.length; vertex += 3) {
            local.set(vertices[vertex], vertices[vertex + 1], vertices[vertex + 2]);
            Vector3.TransformCoordinatesToRef(local, transform, world);
            if (pose === standing) lowestStandingPoint = Math.min(lowestStandingPoint, world.y);
            else if (pose === down) lowestDownPoint = Math.min(lowestDownPoint, world.y);
            else lowestMovingPoint = Math.min(lowestMovingPoint, world.y);
            const radius = Math.hypot(world.x, world.z);
            if (radius > sweptRadius) {
              sweptRadius = radius;
              limitingMesh = mesh.name;
            }
          }
        }
      }
    }
    const result = {
      profileId,
      sweptRadiusMeters: sweptRadius,
      clearanceRadiusMeters: profile.body.clearanceRadiusMeters,
      lowestStandingPointMeters: lowestStandingPoint,
      lowestDownPointMeters: lowestDownPoint,
      lowestMovingPointMeters: lowestMovingPoint,
      limitingMesh,
    };
    cases.push(result);
    visuals.update([]);
    assert.equal(scene.meshes.length, 0, 'removing contact must dispose all model meshes');
    assert.equal(
      shadows.getShadowMap()?.renderList?.length,
      0,
      'removing contact must clear casters',
    );
  }
} finally {
  visuals.dispose();
  scene.dispose();
  engine.dispose();
}

console.log(JSON.stringify({ cases }, null, 2));
for (const result of cases) {
  assert(
    result.sweptRadiusMeters <= result.clearanceRadiusMeters,
    `${result.profileId} exceeds clearance at ${result.limitingMesh}`,
  );
  assert(
    Math.abs(result.lowestStandingPointMeters) <= 0.035,
    `${result.profileId} must stand within 3.5 cm of the surface`,
  );
  assert(
    Math.abs(result.lowestDownPointMeters) <= 0.035,
    `${result.profileId} must lie within 3.5 cm of the surface`,
  );
  assert(
    result.lowestMovingPointMeters >= -0.035,
    `${result.profileId} must not sink below the surface in motion`,
  );
}
