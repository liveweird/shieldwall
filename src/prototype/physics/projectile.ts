import { initializeRapier } from './rapier.js';
import type { ProjectileSweepResult } from './types.js';

/**
 * Sweeps a 4 cm projectile through a wall in one deliberately large fixed step.
 * A discrete end-point test would miss this obstacle.
 */
export async function runProjectileSweep(): Promise<ProjectileSweepResult> {
  const RAPIER = await initializeRapier();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });

  try {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 1.5, 2).setTranslation(0, 1.5, 0),
    );
    // Populate Rapier's broad-phase index before querying the static scene.
    world.step();

    const speedMetersPerSecond = 300;
    const stepSeconds = 0.05;
    const travelMeters = speedMetersPerSecond * stepSeconds;
    const start = { x: -5, y: 1, z: 0 };
    const displacement = { x: travelMeters, y: 0, z: 0 };
    const hit = world.castShape(
      start,
      { x: 0, y: 0, z: 0, w: 1 },
      displacement,
      new RAPIER.Ball(0.04),
      0,
      1,
      true,
    );

    return {
      hit: hit !== null,
      speedMetersPerSecond,
      stepSeconds,
      travelMeters,
      timeOfImpact: hit?.time_of_impact ?? null,
      impactDistanceMeters:
        hit === null ? null : hit.time_of_impact * travelMeters,
    };
  } finally {
    world.free();
  }
}
