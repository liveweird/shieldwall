import { describe, expect, it } from 'vitest';
import type { GroundPointMeters, Scenario } from '../../packages/contracts/src/index.js';
import {
  createRaisedBridgeScenario,
  RAISED_BRIDGE_DECK_DESTINATION as DECK,
  RAISED_BRIDGE_GROUND_ID as GROUND,
  RAISED_BRIDGE_NORTH_DESTINATION as NORTH,
  RAISED_BRIDGE_NORTH_RAMP_ID as NORTH_RAMP,
  RAISED_BRIDGE_PLATFORM_ID as PLATFORM,
  RAISED_BRIDGE_SOUTH_DESTINATION as SOUTH,
  RAISED_BRIDGE_SOUTH_RAMP_ID as SOUTH_RAMP,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { advanceSupportedStep } from '../../packages/simulation/src/surfaceMovement.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';
import {
  type SupportedPosition,
  type SurfaceRouteStep,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';

function geometryFor(scenario: Scenario) {
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  return {
    terrain,
    geometry: new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
      false,
      [],
      terrain,
    ),
  };
}

function at(
  geometry: WalkableStructureGeometry,
  supportId: string,
  point: GroundPointMeters,
): SupportedPosition {
  return { supportId, positionMeters: geometry.supportPose(supportId, point)! };
}

function route(
  geometry: WalkableStructureGeometry,
  from: SupportedPosition,
  target: SupportedPosition,
): readonly SurfaceRouteStep[] {
  return geometry.route(from, target, CHARACTER_RADIUS_METERS)!;
}

function traverse(
  geometry: WalkableStructureGeometry,
  from: SupportedPosition,
  steps: readonly SurfaceRouteStep[],
  onStep: (previous: SupportedPosition, next: SupportedPosition) => void = () => undefined,
): { position: SupportedPosition; ticks: number } {
  let position = from;
  let ticks = 0;
  for (const step of steps) {
    while (true) {
      if (ticks > 2_000)
        throw new Error('Movement did not reach its terrain or bridge destination.');
      const { arrived, position: next } = advanceSupportedStep(geometry, position, step, 0.075);
      onStep(position, next);
      if (next.supportId === position.supportId && !arrived) expect(next).not.toEqual(position);
      position = next;
      ticks += 1;
      if (arrived) break;
    }
  }
  return { position, ticks };
}

describe('terrain-aware suspended bridge geometry', () => {
  it('chooses the legal ramp on each bank and preserves ordering when the links are reversed', () => {
    const scenario = createRaisedBridgeScenario('blocked-ford');
    const { geometry } = geometryFor(scenario);
    const south = at(geometry, GROUND, SOUTH);
    const north = at(geometry, GROUND, NORTH);
    const deck = at(geometry, PLATFORM, DECK);
    const climb = route(geometry, south, deck);
    const descend = route(geometry, deck, north);
    expect(geometry.route(south, north, CHARACTER_RADIUS_METERS)).toBeUndefined();
    expect(geometry.supportPose(GROUND, DECK, CHARACTER_RADIUS_METERS)).toBeUndefined();
    expect(new Set(climb.map(({ supportId }) => supportId))).toEqual(
      new Set([GROUND, SOUTH_RAMP, PLATFORM]),
    );
    expect(new Set(descend.map(({ supportId }) => supportId))).toEqual(
      new Set([PLATFORM, NORTH_RAMP, GROUND]),
    );
    const crossed = traverse(geometry, traverse(geometry, south, climb).position, descend);
    expect(crossed.position).toEqual(north);
    expect(
      traverse(
        geometry,
        traverse(geometry, north, route(geometry, north, deck)).position,
        route(geometry, deck, south),
      ).position,
    ).toEqual(south);

    scenario.walkableStructure!.stairs.reverse();
    const reordered = geometryFor(scenario).geometry;
    expect(route(reordered, south, deck)).toEqual(climb);
    expect(route(reordered, deck, north)).toEqual(descend);

    // Both ramps are reachable through the open ford. The first lexical ramp is farther from South.
    const open = geometryFor(createRaisedBridgeScenario()).geometry;
    expect(open.connections[0].connectionId).toBe(NORTH_RAMP);
    expect(route(open, south, deck)).toEqual(climb);
    expect(route(open, deck, south)).toEqual(route(reordered, deck, south));
  });

  it('follows a real ford for a ground order with sampled elevations and legal swept footing', () => {
    const { geometry, terrain } = geometryFor(createRaisedBridgeScenario());
    const south = at(geometry, GROUND, SOUTH);
    const north = at(geometry, GROUND, NORTH);
    let maximumDepth = 0;
    const crossed = traverse(geometry, south, route(geometry, south, north), (previous, next) => {
      expect(next.supportId).toBe(GROUND);
      const sample = terrain.sample(next.positionMeters)!;
      const sweep = terrain.inspectSweep(
        { from: previous.positionMeters, to: next.positionMeters },
        INFANTRY_TRAVERSAL_PROFILE,
      );
      expect(sweep.traversable).toBe(true);
      expect(sweep.travelCostMeters).toBeLessThanOrEqual(0.075 + 1e-8);
      expect(next.positionMeters.y).toBe(sample.heightMeters);
      if (Math.abs(next.positionMeters.z) < 0.1) expect(next.positionMeters.x).toBeGreaterThan(3);
      maximumDepth = Math.max(maximumDepth, sample.waterDepthMeters);
    });
    expect(crossed.position).toEqual(north);
    expect(maximumDepth).toBeCloseTo(0.32);
  });

  it('can replan after stopping in either landing seam or mid-ramp', () => {
    const { geometry } = geometryFor(createRaisedBridgeScenario('blocked-ford'));
    const south = at(geometry, GROUND, SOUTH);
    const north = at(geometry, GROUND, NORTH);
    const deck = at(geometry, PLATFORM, DECK);
    for (const stopped of [
      at(geometry, GROUND, { x: -6, z: -10.1 }),
      at(geometry, SOUTH_RAMP, { x: -6, z: -7.5 }),
      at(geometry, PLATFORM, { x: -6, z: -4.9 }),
    ]) {
      expect(traverse(geometry, stopped, route(geometry, stopped, south)).position).toEqual(south);
      expect(traverse(geometry, stopped, route(geometry, stopped, deck)).position).toEqual(deck);
    }
    for (const stopped of [
      at(geometry, GROUND, { x: -6, z: 10.1 }),
      at(geometry, NORTH_RAMP, { x: -6, z: 7.5 }),
      at(geometry, PLATFORM, { x: -6, z: 4.9 }),
    ]) {
      expect(traverse(geometry, stopped, route(geometry, stopped, north)).position).toEqual(north);
      expect(traverse(geometry, stopped, route(geometry, stopped, deck)).position).toEqual(deck);
    }
  });

  it('rejects flat move steps through ramp prisms and support swaps away from the shared landing', () => {
    const { geometry } = geometryFor(createRaisedBridgeScenario());
    // At rest the same static margin used by TerrainNavigation must fit alongside the ramp.
    expect(
      geometry.supportPose(GROUND, { x: -4.46, z: -7.5 }, CHARACTER_RADIUS_METERS),
    ).toBeUndefined();
    expect(
      geometry.supportPose(GROUND, { x: -4.42, z: -7.5 }, CHARACTER_RADIUS_METERS),
    ).toBeDefined();
    const from = at(geometry, GROUND, { x: -4, z: -7.5 });
    const to = { ...at(geometry, GROUND, { x: -8, z: -7.5 }), kind: 'destination' as const };
    expect(() => advanceSupportedStep(geometry, from, to, 10)).toThrow(/ramp footprints/);

    const sideOfToe = { x: -6.5, z: -10 };
    const under = at(geometry, GROUND, sideOfToe);
    const onto = { ...at(geometry, SOUTH_RAMP, sideOfToe), kind: 'transition' as const };
    expect(() => advanceSupportedStep(geometry, under, onto, 0)).toThrow(/shared landing/);
  });

  it('validates slope, water, and slab clearance across full footprints', () => {
    const scenario = createRaisedBridgeScenario();
    const { arenaBoundsMeters } = scenario;
    scenario.terrain = sampleTerrain(
      arenaBoundsMeters,
      64,
      64,
      (x, z) => (x === -5 && z === -8 ? 0.2 : 0),
      () => ({ surface: 'grass' }),
    );
    expect(() => geometryFor(scenario)).toThrow(/flat ground/);
    scenario.terrain = sampleTerrain(
      arenaBoundsMeters,
      64,
      64,
      () => 0,
      (x, z) => ({
        surface: 'grass',
        ...(x > -7 && x < -5 && z > 7 && z < 9 ? { waterSurfaceMeters: 0.2 } : {}),
      }),
    );
    expect(() => geometryFor(scenario)).toThrow(/above the water/);
    scenario.terrain = sampleTerrain(
      arenaBoundsMeters,
      64,
      64,
      (x, z) => (x === -6 && z === 0 ? 0.5 : 0),
      () => ({ surface: 'grass' }),
    );
    expect(() => geometryFor(scenario)).toThrow(/clear the terrain/);
    expect(
      () => new WalkableStructureGeometry(scenario.walkableStructure!, arenaBoundsMeters),
    ).toThrow(/one platform and one stair/);
  });

  it('requires the deck top to clear water within its footprint', () => {
    const scenario = createRaisedBridgeScenario();
    const [{ elevationMeters }] = scenario.walkableStructure!.platforms;
    const floodedPatch = (height: number, xCenter = -6) =>
      sampleTerrain(
        scenario.arenaBoundsMeters,
        64,
        64,
        () => 0,
        (x, z) => ({
          surface: 'grass',
          ...(Math.abs(x - xCenter) < 0.4 && Math.abs(z) < 0.4
            ? { waterSurfaceMeters: height }
            : {}),
        }),
      );
    for (const height of [elevationMeters, elevationMeters + 0.1]) {
      scenario.terrain = floodedPatch(height);
      expect(() => geometryFor(scenario)).toThrow(/deck must stay above the water/);
    }
    scenario.terrain = floodedPatch(elevationMeters - 0.01);
    expect(geometryFor(scenario).geometry.supportPose(PLATFORM, DECK)?.y).toBe(elevationMeters);
    scenario.terrain = floodedPatch(elevationMeters + 0.1, 6);
    expect(geometryFor(scenario).geometry.supportPose(PLATFORM, DECK)?.y).toBe(elevationMeters);
  });
});
