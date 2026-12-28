import { describe, expect, it } from 'vitest';
import { FerrySystem } from '../../packages/simulation/src/ferries.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';
import { createFerryScenario } from '../../packages/simulation/src/ferryScenario.js';
import { createFerryRouteScenario } from '../../packages/simulation/src/ferryRouteScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

const bounds = { minX: -8, maxX: 8, minZ: -8, maxZ: 8 };
const { body, minimumWaterDepthMeters } = SHUTTLE_FERRY_PROFILE;

function channel(shoalX: number, shoalZ: number) {
  return new TerrainModel(
    bounds,
    sampleTerrain(
      bounds,
      32,
      32,
      (x, z) => (x === shoalX && z === shoalZ ? -0.5 : -1.6),
      () => ({ surface: 'stone', waterSurfaceMeters: 0 }),
    ),
  );
}

describe('swept hull clearance', () => {
  it('finds no direct passage through Reed Shoal but clears every authored leg and turn', () => {
    const scenario = createFerryRouteScenario();
    const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const [south, north] = scenario.waterTransport!.landings;
    const from = south.berthPositionMeters;
    const to = north.berthPositionMeters;
    expect(
      model.waterSupportsVesselSweep({ from, to }, body, Math.PI, minimumWaterDepthMeters),
    ).toBe(false);

    const path = [from, ...scenario.waterTransport!.corridors[0].waypointsMeters!, to];
    const diameter = Math.hypot(body.widthMeters, body.lengthMeters);
    for (const [index, point] of path.entries()) {
      expect(
        model.waterSupportsVesselSweep(
          { from: point, to: point },
          { widthMeters: diameter, lengthMeters: diameter },
          0,
          minimumWaterDepthMeters,
        ),
      ).toBe(true);
      if (index === 0) continue;
      const start = path[index - 1];
      const facing = Math.atan2(point.x - start.x, point.z - start.z);
      expect(
        model.waterSupportsVesselSweep(
          { from: start, to: point },
          body,
          facing,
          minimumWaterDepthMeters,
        ),
      ).toBe(true);
    }
  });

  it('rejects an authored corridor that crosses a shoal beside its centerline', () => {
    const scenario = createFerryScenario();
    const { arenaBoundsMeters, waterTransport } = scenario;
    const terrain = scenario.terrain!;
    const zIndex = -arenaBoundsMeters.minZ;
    const xIndex = 1 - arenaBoundsMeters.minX;
    terrain.heightsMeters[zIndex * (terrain.cellsX + 1) + xIndex] = -0.5;
    const model = new TerrainModel(arenaBoundsMeters, terrain);
    expect(() => new FerrySystem(waterTransport!, model, arenaBoundsMeters, [])).toThrow(
      'lacks safe hull clearance',
    );
  });

  it('finds a narrow shoal beneath the deck between the center and corners', () => {
    const terrain = channel(0.5, 1.5);
    const position = { x: 0, y: 0, z: 0 };
    expect(
      terrain.waterSupportsVesselSweep(
        { from: position, to: position },
        body,
        0,
        minimumWaterDepthMeters,
      ),
    ).toBe(false);
    expect(
      channel(2, 1.5).waterSupportsVesselSweep(
        { from: position, to: position },
        body,
        0,
        minimumWaterDepthMeters,
      ),
    ).toBe(true);
  });

  it('rejects a shallow strip between clear berths in either direction', () => {
    const terrain = channel(0.5, 0);
    const from = { x: 0, y: 0, z: -4 };
    const to = { x: 0, y: 0, z: 4 };
    expect(
      terrain.waterSupportsVesselSweep({ from, to: from }, body, 0, minimumWaterDepthMeters),
    ).toBe(true);
    expect(
      terrain.waterSupportsVesselSweep({ from: to, to }, body, Math.PI, minimumWaterDepthMeters),
    ).toBe(true);
    expect(terrain.waterSupportsVesselSweep({ from, to }, body, 0, minimumWaterDepthMeters)).toBe(
      false,
    );
    expect(
      terrain.waterSupportsVesselSweep(
        { from: to, to: from },
        body,
        Math.PI,
        minimumWaterDepthMeters,
      ),
    ).toBe(false);
  });
});
