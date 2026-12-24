import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  parseWorkerResponse,
  TICK_HZ,
  type Command,
  type CommandOrder,
  type Scenario,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { createPerceptionScenario } from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import {
  createFordScenario,
  createTerrainSightScenario,
} from '../../packages/simulation/src/terrainScenario.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'terrain-test';
const prof = INFANTRY_TRAVERSAL_PROFILE;

beforeAll(async () => {
  await initializeRapier();
});

function session(scenario: Scenario) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function command(commandId: string, groupId: string, order: CommandOrder): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  };
}

function course(kind: 'dry' | 'mud' | 'uphill' | 'water'): Scenario {
  const scenario = createTerrainSightScenario();
  const runner = scenario.entities[0];
  const enemy = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const bound = 8;
  const cells = bound * 2;
  const heightsMeters: number[] = [];
  const surface: Scenario['terrain'] = { cellsX: cells, cellsZ: cells, heightsMeters, cells: [] };
  for (let z = -bound; z <= bound; z += 1) {
    const elevation = kind === 'uphill' ? -z * 0.25 : kind === 'water' ? -0.35 : 0;
    for (let x = -bound; x <= bound; x += 1) {
      heightsMeters.push(elevation);
      if (x < bound && z < bound)
        surface.cells.push({
          surface: kind === 'mud' ? 'mud' : 'grass',
          ...(kind === 'water' ? { waterSurfaceMeters: 0 } : {}),
        });
    }
  }
  runner.positionMeters = {
    x: 0,
    y: kind === 'uphill' ? -1.25 : kind === 'water' ? -0.35 : 0,
    z: 5,
  };
  enemy.positionMeters = {
    x: 7,
    y: kind === 'uphill' ? -1.75 : kind === 'water' ? -0.35 : 0,
    z: 7,
  };
  return {
    ...scenario,
    scenarioId: `terrain-course-${kind}`,
    arenaBoundsMeters: { minX: -bound, maxX: bound, minZ: -bound, maxZ: bound },
    terrain: surface,
    entities: [runner, enemy],
    groups: [
      { groupId: 'reed-line', factionId: 'reed', memberIds: [runner.entityId] },
      { groupId: 'hill-line', factionId: 'hill', memberIds: [enemy.entityId] },
    ],
  };
}

function traverse(kind: 'dry' | 'mud' | 'uphill' | 'water') {
  const scenario = course(kind);
  const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const battle = session(scenario);
  try {
    expect(
      battle.submit(
        'reed',
        command('travel', 'reed-line', {
          kind: 'move',
          destinationMeters: { x: 0, z: -5 },
        }),
      ).status,
    ).toBe('accepted');
    let observation = battle.observe('reed');
    while (battle.tick < 600 && observation.ownGroups[0].movement?.status !== 'arrived') {
      const previous = observation.ownEntities[0];
      battle.advanceTicks(1);
      observation = battle.observe('reed');
      const current = observation.ownEntities[0];
      const sample = model.sample(current.positionMeters)!;
      expect(current.positionMeters.y).toBeCloseTo(sample.heightMeters, 9);
      const sweep = model.inspectSweep(
        { from: previous.positionMeters, to: current.positionMeters },
        prof,
      );
      const allowance =
        characterReadiness(previous.equipment!, previous.condition!, previous.ammunition)
          .movementSpeedMetersPerSecond / TICK_HZ;
      expect(sweep.traversable).toBe(true);
      expect(sweep.travelCostMeters).toBeLessThanOrEqual(allowance + 1e-8);
    }
    expect(observation.ownGroups[0].movement?.status).toBe('arrived');
    return { tick: battle.tick, stamina: observation.ownEntities[0].condition!.stamina };
  } finally {
    battle.dispose();
  }
}

describe('S18 authoritative terrain sessions', () => {
  it('requires compatible terrain and grounded spawn/obstacle data', () => {
    const authored = createFordScenario();
    const spilling = course('dry');
    spilling.terrain!.cells[0].waterSurfaceMeters = 0.4;
    const rejected = [
      { ...authored, terrain: undefined },
      { ...createPerceptionScenario(), terrain: authored.terrain },
      { ...authored, contactPolicy: 'hidden' },
      {
        ...authored,
        entities: authored.entities.map((entity) => ({
          ...entity,
          positionMeters: { ...entity.positionMeters, y: 0 },
        })),
      },
      { ...authored, obstacles: [{ ...authored.obstacles![0], baseElevationMeters: 1 }] },
      spilling,
    ];
    for (const invalid of rejected) expect(() => session(invalid as Scenario)).toThrow();
    const battle = session(authored);
    try {
      const observation = battle.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(observation.rulesetId).toBe('m3-terrain-v1');
      expect(observation.terrain).toEqual(authored.terrain);
      expect(observation.ownEntities[0].positionMeters.y).toBeCloseTo(0.28);
    } finally {
      battle.dispose();
    }
  });

  it('slows and fatigues the same warrior on mud, uphill ground and shallow water', () => {
    const dry = traverse('dry');
    for (const kind of ['mud', 'uphill', 'water'] as const) {
      const result = traverse(kind);
      expect(result.tick).toBeGreaterThan(dry.tick);
      expect(result.stamina).toBeLessThan(dry.stamina);
    }
  });

  it('keeps reformation and guarded withdrawal on the slope with a common bounded step', () => {
    const scenario = course('uphill');
    const members = Array.from({ length: 4 }, (_, index) => {
      const entity = structuredClone(scenario.entities[0]);
      entity.entityId = `reed-slope-${index}`;
      entity.positionMeters.x = index - 1.5;
      return entity;
    });
    scenario.entities = [...members, scenario.entities[1]];
    scenario.groups[0].memberIds = members.map(({ entityId }) => entityId);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const battle = session(scenario);
    try {
      battle.submit(
        'reed',
        command('form-slope-column', 'reed-line', {
          kind: 'form',
          formation: { filesPerRank: 1, facingRadians: 0 },
        }),
      );
      battle.advanceTicks(150);
      const formed = battle.observe('reed');
      expect(formed.ownGroups[0].movement?.status).toBe('arrived');
      expect(formed.ownEntities.every(({ facingRadians }) => facingRadians === 0)).toBe(true);
      expect(new Set(formed.ownEntities.map(({ positionMeters }) => positionMeters.y)).size).toBe(
        4,
      );
      battle.submit(
        'reed',
        command('withdraw-slope-column', 'reed-line', {
          kind: 'move',
          style: 'withdraw',
          destinationMeters: { x: 0, z: -2 },
        }),
      );
      let previous = formed;
      for (let step = 0; step < 400; step += 1) {
        battle.advanceTicks(1);
        const next = battle.observe('reed');
        for (const [index, entity] of next.ownEntities.entries()) {
          const before = previous.ownEntities[index];
          const sweep = terrain.inspectSweep(
            { from: before.positionMeters, to: entity.positionMeters },
            prof,
          );
          const base =
            characterReadiness(before.equipment!, before.condition!, before.ammunition)
              .movementSpeedMetersPerSecond / 30;
          expect(sweep.travelCostMeters).toBeLessThanOrEqual(base * 0.5 + 1e-8);
          expect(entity.positionMeters.y).toBeCloseTo(
            terrain.sample(entity.positionMeters)!.heightMeters,
            9,
          );
          expect(entity.facingRadians).toBe(0);
        }
        previous = next;
        if (next.ownGroups[0].movement?.status === 'arrived') break;
      }
      expect(previous.ownGroups[0].movement?.status).toBe('arrived');
    } finally {
      battle.dispose();
    }
  });

  it('rejects a deep-water destination and takes an intact formation across the shallow ford', () => {
    const scenario = createFordScenario();
    scenario.skirmish!.aiFactionIds = [];
    const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const battle = session(scenario);
    try {
      expect(
        battle.submit(
          'reed',
          command('deep-water', 'reed-wall', {
            kind: 'move',
            destinationMeters: { x: -12, z: 0 },
          }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        battle.submit(
          'reed',
          command('across-ford', 'reed-wall', {
            kind: 'move',
            destinationMeters: { x: -8, z: -11 },
          }),
        ).status,
      ).toBe('accepted');
      let deepest = 0;
      let highestCrossingX = 0;
      let arrived = false;
      for (let step = 0; step < 140; step += 1) {
        battle.advanceTicks(10);
        const observation = battle.observe('reed');
        for (const entity of observation.ownEntities.filter(({ entityId }) =>
          entityId.startsWith('reed-wall-'),
        )) {
          const sample = model.sample(entity.positionMeters)!;
          expect(entity.positionMeters.y).toBeCloseTo(sample.heightMeters, 9);
          expect(sample.waterDepthMeters).toBeLessThanOrEqual(prof.maxWadingDepthMeters + 1e-8);
          if (sample.waterDepthMeters > 0) {
            deepest = Math.max(deepest, sample.waterDepthMeters);
            highestCrossingX = Math.max(highestCrossingX, Math.abs(entity.positionMeters.x));
          }
        }
        if (observation.ownGroups[0].movement?.status === 'arrived') {
          arrived = true;
          break;
        }
      }
      expect(arrived).toBe(true);
      expect(deepest).toBeGreaterThan(0.3);
      expect(highestCrossingX).toBeLessThan(9);
      const trace = parseReplayTrace(battle.exportTrace());
      const repeated = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(repeated.exportTrace()).toEqual(trace);
      } finally {
        repeated.dispose();
      }
    } finally {
      battle.dispose();
    }
  }, 30_000);

  it('applies terrain-aware routing and perception to the CPU in the ford battle', () => {
    const battle = session(createFordScenario());
    try {
      battle.advanceTicks(180);
      const trace = battle.exportTrace();
      expect(trace.commands).toContainEqual(
        expect.objectContaining({
          origin: 'ai',
          command: expect.objectContaining({ order: expect.objectContaining({ kind: 'move' }) }),
          outcome: expect.objectContaining({ status: 'executed' }),
        }),
      );
      expect(battle.terrainDiagnostics()!.expandedNodes).toBeGreaterThan(0);
    } finally {
      battle.dispose();
    }
  });

  it.each([1, 2, 4] as const)('matches a headless march at %i× through the real Worker', (rate) => {
    const scenario = course('water');
    const battle = session(scenario);
    const responses: WorkerResponse[] = [];
    const worker = new WorkerSession(
      (value) => responses.push(parseWorkerResponse(value)),
      createRapierSpatialQueries,
    );
    let sequence = 0;
    function send(payload: WorkerRequestPayload, now = 0) {
      const requestId = `terrain-request-${++sequence}`;
      worker.receive({ schemaVersion: 1, requestId, messageKind: 'request', payload }, now);
      return responses.find((response) => response.requestId === requestId)?.payload;
    }
    try {
      const move = command('march', 'reed-line', {
        kind: 'move',
        destinationMeters: { x: 0, z: -5 },
      });
      battle.submit('reed', move);
      battle.advanceTicks(100);
      send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
      send({ kind: 'submit-command', command: move });
      worker.pulse(150);
      expect(send({ kind: 'observe' }, 150)).toMatchObject({ observation: { tick: 0 } });
      send({ kind: 'set-rate', rate }, 150);
      let now = 150;
      let tick = 0;
      while (tick < 100 && now < 4_150) {
        now += 5;
        worker.pulse(now);
        const frame = responses.at(-1)?.payload;
        if (frame?.kind === 'frame') tick = frame.observation.tick;
      }
      expect(tick).toBe(100);
      expect(send({ kind: 'observe' }, now)).toMatchObject({ observation: battle.observe('reed') });
    } finally {
      worker.dispose();
      battle.dispose();
    }
  });
});
