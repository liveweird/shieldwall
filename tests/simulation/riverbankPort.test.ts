import { beforeAll, expect, it } from 'vitest';
import {
  parseScenario,
  type HeadlessRun,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createFerryCargoScenario,
  FERRY_CARGO_ID,
} from '../../packages/simulation/src/ferryCargoScenario.js';
import {
  FERRY_CREW_ID,
  FERRY_GUARD_CLEAR,
  FERRY_ID,
  FERRY_LAYOUTS,
  FERRY_NORTH_LANDING_ID,
  FERRY_SOUTH_LANDING_ID,
} from '../../packages/simulation/src/ferryScenario.js';
import { ferryCargoRun, ferryRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  createRiverbankPortScenario,
  RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
  RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
} from '../../packages/simulation/src/riverbankPortScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

beforeAll(initializeRapier);

function throughTick(input: HeadlessRun, finalTick: number) {
  return runHeadless(
    {
      ...input,
      finalTick,
      commands: input.commands!.filter((item) => item.receivedTick <= finalTick),
    },
    createRapierSpatialQueries,
  );
}

function downwardImpact(scenario: Scenario, terrain: TerrainModel, x: number, z: number) {
  const projectiles = new ProjectileSystem();
  projectiles.launch([
    {
      projectileId: 'warehouse-roof-probe',
      arrowProfileId: 'norse-iron-arrow',
      releasedTick: 0,
      positionMeters: { x, y: 6, z },
      velocityMetersPerSecond: { x: 0, y: -20, z: 0 },
      shooterId: 'test-archer',
      factionId: 'reed',
      sequence: 1,
    },
  ]);
  for (let tick = 1; tick <= 20 && projectiles.observe().length > 0; tick += 1) {
    projectiles.advance(tick, [], new Map(), scenario.obstacles ?? [], terrain.bounds, terrain);
  }
  return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
}

it('grounds both warehouses and makes their roofs and footprints solid', () => {
  const original = createFerryCargoScenario();
  const port = parseScenario(createRiverbankPortScenario());
  const terrain = new TerrainModel(port.arenaBoundsMeters, port.terrain!);
  const originalNavigation = new TerrainNavigation(terrain, original.obstacles ?? []);
  const portNavigation = new TerrainNavigation(terrain, port.obstacles!);
  const originalSight = createBattleVisibilityGeometry(original.obstacles ?? [], terrain);
  const portSight = createBattleVisibilityGeometry(port.obstacles!, terrain);

  expect(port.obstacles?.map(({ obstacleId }) => obstacleId)).toEqual([
    RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
    RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
  ]);
  for (const [x, z] of [
    [-7.5, -12],
    [8, 12],
  ]) {
    const from = { x: x - 4, z };
    const to = { x: x + 4, z };
    expect(terrain.sample({ x, z })).toMatchObject({ heightMeters: 0.25, waterDepthMeters: 0 });
    expect(originalNavigation.sweepIsClear({ from, to })).toBe(true);
    expect(portNavigation.sweepIsClear({ from, to })).toBe(false);
    expect(originalSight.blocksVision({ ...from, y: 1.8 }, { ...to, y: 1.8 })).toBe(false);
    expect(portSight.blocksVision({ ...from, y: 1.8 }, { ...to, y: 1.8 })).toBe(true);
    expect(portSight.blocksVision({ ...from, y: 3.3 }, { ...to, y: 3.3 })).toBe(false);
    expect(downwardImpact(original, terrain, x, z)).toMatchObject({
      result: 'ground-hit',
      positionMeters: { x, y: expect.closeTo(0.25, 8), z },
    });
    expect(downwardImpact(port, terrain, x, z)).toMatchObject({
      result: 'terrain-hit',
      positionMeters: { x, y: expect.closeTo(3.25, 8), z },
    });
  }
});

it('marks mud and the warehouse tracks on dry banks while preserving the original ferry surfaces', () => {
  const original = createFerryCargoScenario();
  const port = parseScenario(createRiverbankPortScenario());
  const terrain = new TerrainModel(port.arenaBoundsMeters, port.terrain!);
  const originalTerrain = new TerrainModel(original.arenaBoundsMeters, original.terrain!);

  expect(port.terrain!.heightsMeters).toEqual(original.terrain!.heightsMeters);
  for (const [index, cell] of original.terrain!.cells.entries()) {
    const portCell = port.terrain!.cells[index];
    expect({ ...portCell, surface: cell.surface }).toEqual(cell);
    if (cell.waterSurfaceMeters !== undefined) expect(portCell).toEqual(cell);
  }
  for (const side of [-1, 1]) {
    for (const bankDistance of [7.5, 8.5]) {
      expect(terrain.sample({ x: side * 5.5, z: side * bankDistance })).toMatchObject({
        surface: 'mud',
        heightMeters: 0.25,
        waterDepthMeters: 0,
      });
    }
    for (const [x, z] of [
      [3.5, 8.5],
      [5.5, 9.5],
    ]) {
      expect(terrain.sample({ x: side * x, z: side * z })?.surface).toBe('earth');
    }
    for (const x of [-2.5, 0, 2.5]) {
      const apron = { x, z: side * 8 };
      expect(terrain.sample(apron)).toEqual(originalTerrain.sample(apron));
    }
  }
  for (const guardStep of [{ x: 2.5, z: -8 }, { x: 4.25, z: -9.5 }, FERRY_GUARD_CLEAR]) {
    expect(terrain.sample(guardStep)).toEqual(originalTerrain.sample(guardStep));
  }
});

it.each(FERRY_LAYOUTS)(
  'delivers the crate and returns the crew in the %s layout',
  (layout) => {
    const original = ferryCargoRun(layout);
    const scenario = parseScenario(createRiverbankPortScenario(layout));
    expect(scenario.scenarioId).not.toBe(original.scenario.scenarioId);
    expect({
      ...scenario,
      scenarioId: original.scenario.scenarioId,
      obstacles: original.scenario.obstacles,
      terrain: original.scenario.terrain,
    }).toEqual(original.scenario);

    const port: HeadlessRun = { ...original, scenario };
    const outbound = throughTick(port, 450);
    if (layout === 'occupied') {
      expect(outbound.finalFerryCargo).toMatchObject({
        location: { kind: 'aboard', vesselId: FERRY_ID },
        transfer: { action: 'unload', phase: 'awaiting-shore' },
      });
    } else {
      expect(outbound.finalFerryCargo?.location).toEqual({
        kind: 'shore',
        landingId: FERRY_NORTH_LANDING_ID,
      });
    }

    const returnTrip = ferryRun('clear')
      .commands!.filter(({ receivedTick }) => receivedTick >= 730)
      .map(({ command, ...scheduled }) => ({
        ...scheduled,
        receivedTick: scheduled.receivedTick + 170,
        command: { ...command, battleId: original.battleId },
      }));
    const commands = [...original.commands!, ...returnTrip];
    const portTrace = throughTick({ ...port, commands }, 1_420);
    const control = throughTick({ ...original, commands }, 1_420);
    expect(portTrace.commands).toEqual(control.commands);
    for (const { command, outcome } of portTrace.commands) {
      expect(outcome.status, command.commandId).toBe('executed');
    }
    expect(portTrace.finalFerryCargo).toEqual(control.finalFerryCargo);
    expect(portTrace.finalFerryCargo).toEqual({
      cargoId: FERRY_CARGO_ID,
      factionId: 'reed',
      massKilograms: 96,
      location: { kind: 'shore', landingId: FERRY_NORTH_LANDING_ID },
    });
    expect(portTrace.finalFerries).toEqual(control.finalFerries);
    expect(portTrace.finalFerries?.[0].landingId).toBe(FERRY_SOUTH_LANDING_ID);
    expect(portTrace.finalFerries?.[0].manifest).toBeUndefined();
    const reed = portTrace.finalObservations![0];
    const crew = reed.ownEntities.filter(({ entityId }) => entityId.startsWith('reed-passenger-'));
    expect(crew).toHaveLength(2);
    expect(crew.every(({ positionMeters }) => positionMeters.z > 11)).toBe(true);
    if (layout === 'occupied') {
      expect(
        reed.ownEntities.find(({ entityId }) => entityId === 'reed-cargo-guard-1')?.positionMeters,
      ).toMatchObject(FERRY_GUARD_CLEAR);
    }

    for (const trace of [portTrace, control]) {
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    }
  },
  30_000,
);

it('leaves the deep channel impassable to a foot order', () => {
  const input = ferryRun('clear');
  const trace = throughTick({ ...input, scenario: createRiverbankPortScenario() }, 19);
  expect(
    trace.finalObservations![0].ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID)
      ?.movement,
  ).toMatchObject({ status: 'blocked', reason: 'no-route' });
});
