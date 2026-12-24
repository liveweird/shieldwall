import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  parseFactionObservation,
  parseWorkerResponse,
  type CommandOrder,
  type Scenario,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { createObstacleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { FIRE_RULESET_ID, STRUCTURES_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  distanceSquared,
  segmentsWithinDistance,
  type StaticSpatialFactory,
} from '../../packages/simulation/src/spatial.js';
import { createStructureScenario } from '../../packages/simulation/src/structureScenario.js';
import {
  createTerrainTrafficScenario,
  terrainTrafficOrders,
} from '../../packages/simulation/src/terrainTrafficScenario.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const battleId = 'structure-test';
const gateId = 'timber-gate';
const crossingId = 'reed-crossing';
const gateCenter = { x: -0.5, z: 0 };
const oppositeBank = { x: -0.5, z: -9 };

beforeAll(async () => initializeRapier());

function drill(preset: 'dry' | 'wet' = 'dry'): Scenario {
  const scenario = createStructureScenario(preset);
  scenario.skirmish!.aiFactionIds = [];
  return scenario;
}

function issue(order: CommandOrder, commandId = 'inspect-crossing') {
  return {
    schemaVersion: 1 as const,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId: crossingId,
    groupRevision: 1,
    order,
  };
}

function recordWorlds() {
  const worlds: {
    obstacleIds: string[];
    queries: ReturnType<StaticSpatialFactory>;
    disposed: ReturnType<typeof vi.fn>;
  }[] = [];
  const factory: StaticSpatialFactory = (bounds, obstacles) => {
    const queries = createRapierSpatialQueries(bounds, obstacles);
    const dispose = queries.dispose.bind(queries);
    const disposed = vi.fn(dispose);
    queries.dispose = disposed;
    worlds.push({ obstacleIds: obstacles.map(({ obstacleId }) => obstacleId), queries, disposed });
    return queries;
  };
  return { worlds, factory };
}

describe('S19b structure topology', () => {
  it('requires the structure ruleset and unique references to grounded timber fuel', () => {
    const scenario = drill();
    expect(
      () =>
        new BattleSession(
          battleId,
          { ...scenario, structures: undefined },
          createRapierSpatialQueries,
        ),
    ).toThrow(/requires authored structures/);
    expect(
      () =>
        new BattleSession(
          battleId,
          { ...scenario, rulesetId: FIRE_RULESET_ID },
          createRapierSpatialQueries,
        ),
    ).toThrow(/earlier rulesets/);
    scenario.structures![0].fuelPatchId = 'missing-fuel';
    expect(() => new BattleSession(battleId, scenario, createRapierSpatialQueries)).toThrow(
      /reference an authored/,
    );
  });

  it('removes actual cover once and resumes a pending move through the newly observed opening', () => {
    const { worlds, factory } = recordWorlds();
    const session = new BattleSession(battleId, drill(), factory);
    const path = [
      { x: 0, y: 0, z: 3 },
      { x: 0, y: 0, z: -3 },
    ];
    const acrossWall = [
      { x: -5, y: 0, z: 3 },
      { x: -5, y: 0, z: -3 },
    ];
    try {
      const initial = session.observe('reed');
      expect(parseFactionObservation(initial)).toEqual(initial);
      expect(initial.structures?.[0]).toMatchObject({
        obstacle: { obstacleId: gateId },
        status: 'intact',
      });
      expect(
        createObstacleVisibilityGeometry(initial.obstacles!).blocksVision(
          { x: 0, y: 1.62, z: 3 },
          { x: 0, y: 1.62, z: -3 },
        ),
      ).toBe(true);
      expect(worlds[0].queries.liftedSweepIsClear!(path)).toBe(false);
      expect(calculateRoutePreview(initial, crossingId, gateCenter)?.kind).toBe('unreachable');
      expect(
        calculateRoutePreview(initial, crossingId, oppositeBank)?.points.some(
          ({ x }) => Math.abs(x) > 13,
        ),
      ).toBe(true);
      const move = issue({ kind: 'move', destinationMeters: gateCenter });
      expect(session.submit('reed', move).status).toBe('accepted');
      session.advanceTicks(46);
      expect(session.observe('reed').structures?.[0]).toMatchObject({ status: 'burning' });
      expect(
        session.observe('reed').ownGroups.find(({ groupId }) => groupId === crossingId)?.movement,
      ).toMatchObject({ commandId: move.commandId, status: 'blocked', reason: 'no-route' });
      while (worlds.length === 1 && session.tick < 500) session.advanceTicks(1);
      expect(worlds).toHaveLength(2);
      expect(worlds[0].disposed).toHaveBeenCalledTimes(1);
      expect(worlds[1].obstacleIds).toEqual(['western-stone-wall', 'eastern-stone-wall']);
      expect(worlds[1].queries.liftedSweepIsClear!(path)).toBe(true);
      expect(worlds[1].queries.liftedSweepIsClear!(acrossWall)).toBe(false);
      session.advanceTicks(500);
      const crossed = session.observe('reed');
      expect(crossed.structures?.[0]).toMatchObject({ status: 'destroyed' });
      expect(crossed.obstacles?.some(({ obstacleId }) => obstacleId === gateId)).toBe(false);
      expect(
        createObstacleVisibilityGeometry(crossed.obstacles!).blocksVision(
          { x: 0, y: 1.62, z: 3 },
          { x: 0, y: 1.62, z: -3 },
        ),
      ).toBe(false);
      expect(
        crossed.enemyContacts.some(
          ({ entityId, visibility }) =>
            entityId.startsWith('hill-screen-') && visibility === 'visible',
        ),
      ).toBe(true);
      const crossing = crossed.ownGroups.find(({ groupId }) => groupId === crossingId)!;
      expect(crossing).toMatchObject({
        revision: 1,
        movement: { commandId: move.commandId, status: 'arrived' },
      });
      for (const entity of crossed.ownEntities.filter(({ entityId }) =>
        crossing.memberIds.includes(entityId),
      )) {
        expect(entity.positionMeters.z).toBeCloseTo(gateCenter.z, 7);
        expect(Math.abs(entity.positionMeters.x)).toBeLessThan(3.2);
      }
      expect(worlds).toHaveLength(2);
      expect(session.commandOutcomes('reed')).toHaveLength(1);
    } finally {
      session.dispose();
    }
    expect(worlds[1].disposed).toHaveBeenCalledTimes(1);
  });

  it('keeps hidden collapse out of Reed forecasts and commands when Hill can inspect the opening', () => {
    const dry = drill();
    for (const entity of dry.entities) {
      if (entity.factionId === 'reed') entity.facingRadians = 0;
    }
    for (const group of dry.groups) {
      if (group.factionId === 'reed') group.initialFormation!.facingRadians = 0;
    }
    const durable = structuredClone(dry);
    durable.structures![0].integritySecondsAtFullFlame = 120;
    const { factory, worlds } = recordWorlds();
    const destroyed = new BattleSession(battleId, dry, factory);
    const standing = new BattleSession(battleId, durable, createRapierSpatialQueries);
    try {
      destroyed.advanceTicks(500);
      standing.advanceTicks(500);
      expect(worlds.length).toBe(2);
      expect(destroyed.observe('hill').structures?.[0]).toMatchObject({ status: 'destroyed' });
      const first = destroyed.observe('reed');
      const second = standing.observe('reed');
      expect(first.structures?.[0]).toMatchObject({
        status: 'intact',
        visibility: 'last-seen',
        observedTick: 0,
      });
      expect(first).toEqual(second);
      expect(calculateRoutePreview(first, crossingId, oppositeBank)).toEqual(
        calculateRoutePreview(second, crossingId, oppositeBank),
      );
      expect(decideAi(first, createAiCommanderState(), [])).toEqual(
        decideAi(second, createAiCommanderState(), []),
      );
      const move = issue({ kind: 'move', destinationMeters: { x: -0.5, z: 18 } });
      expect(destroyed.submit('reed', move)).toEqual(standing.submit('reed', move));
      destroyed.advanceTicks(60);
      standing.advanceTicks(60);
      expect(destroyed.observe('reed')).toEqual(standing.observe('reed'));
    } finally {
      destroyed.dispose();
      standing.dispose();
    }
  }, 15_000);

  it('keeps wet timber standing and the original detour open', () => {
    const { factory, worlds } = recordWorlds();
    const session = new BattleSession(battleId, drill('wet'), factory);
    try {
      session.advanceTicks(800);
      const wet = session.observe('reed');
      expect(worlds).toHaveLength(1);
      expect(wet.structures?.[0]).toMatchObject({ status: 'intact' });
      expect(wet.fireEffects).toEqual([]);
      expect(wet.obstacles?.some(({ obstacleId }) => obstacleId === gateId)).toBe(true);
      expect(
        calculateRoutePreview(wet, crossingId, oppositeBank)?.points.some(
          ({ x }) => Math.abs(x) > 13,
        ),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('releases the old bottleneck claims and safely replans four installed opposing moves', () => {
    const scenario = createTerrainTrafficScenario('single');
    scenario.rulesetId = STRUCTURES_RULESET_ID;
    scenario.environment = createWeatherDefinition('daylight');
    scenario.fire = {
      patches: [
        {
          patchId: 'side-timber',
          materialId: 'timber',
          positionMeters: { x: 6, z: -1.65 },
          radiusMeters: 0.6,
          initialFuelFraction: 0.2,
          initialMoistureFraction: 0.07,
          ignitionTick: 15,
        },
      ],
    };
    scenario.structures = [
      {
        obstacleId: 'stone-gate-0-1',
        fuelPatchId: 'side-timber',
        integritySecondsAtFullFlame: 1.6,
      },
    ];
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const orders = terrainTrafficOrders('single');
      for (const { groupId, destinationMeters } of orders) {
        const command = {
          ...issue({ kind: 'move', destinationMeters }, `cross-${groupId}`),
          groupId,
        };
        expect(session.submit('reed', command).status).toBe('accepted');
      }
      session.advanceTicks(1);
      let previous = session.observe('reed');
      expect(previous.ownGroups.slice(2).map(({ movement }) => movement?.status)).toEqual([
        'blocked',
        'blocked',
      ]);
      for (let tick = 2; tick <= 1_300; tick++) {
        session.advanceTicks(1);
        const next = session.observe('reed');
        const sweeps = next.ownEntities.map(({ positionMeters }, index) => ({
          from: previous.ownEntities[index].positionMeters,
          to: positionMeters,
        }));
        for (const [index, sweep] of sweeps.entries()) {
          const before = previous.ownEntities[index];
          const allowance =
            characterReadiness(before.equipment!, before.condition!, before.ammunition)
              .movementSpeedMetersPerSecond / next.tickHz;
          if (distanceSquared(sweep.from, sweep.to) > (allowance + 1e-8) ** 2)
            throw new Error(`Movement exceeded the warrior's pace at tick ${tick}.`);
          if (
            sweeps
              .slice(index + 1)
              .some((other) => segmentsWithinDistance(sweep, other, CHARACTER_RADIUS_METERS * 2))
          )
            throw new Error(`Overlapping friendly sweeps at tick ${tick}.`);
        }
        previous = next;
        if (next.ownGroups.every(({ movement }) => movement?.status === 'arrived')) break;
      }
      expect(previous.structures?.[0]?.status).toBe('destroyed');
      expect(
        previous.ownGroups.map(({ groupId, movement }) => [
          groupId,
          movement?.commandId,
          movement?.status,
        ]),
      ).toEqual(orders.map(({ groupId }) => [groupId, `cross-${groupId}`, 'arrived']));
      expect(session.commandOutcomes('reed')).toHaveLength(4);
    } finally {
      session.dispose();
    }
  }, 15_000);

  it('replays the CPU maneuver from JSON when destinations round to zero at the gate', () => {
    const session = new BattleSession(
      battleId,
      createStructureScenario(),
      createRapierSpatialQueries,
    );
    try {
      session.submit(
        'reed',
        issue({ kind: 'move', destinationMeters: oppositeBank }, 'orders-reed-crossing'),
      );
      session.submit('reed', {
        ...issue({ kind: 'shoot' }, 'orders-reed-cover'),
        groupId: 'reed-cover',
      });
      session.advanceTicks(850);
      const trace = session.exportTrace();
      expect(
        trace.commands.some(
          ({ origin, command }) =>
            origin === 'ai' &&
            command.order.kind === 'move' &&
            command.order.destinationMeters.z === 0,
        ),
      ).toBe(true);
      const json = JSON.stringify(trace);
      const replayed = replayTrace(JSON.parse(json), createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replayed.exportTrace())).toBe(json);
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
  }, 15_000);

  it.each([1, 2, 4] as const)(
    'matches a paused collapse and command at equal ticks through the %i× Worker',
    (rate) => {
      const scenario = createStructureScenario();
      const direct = new BattleSession(battleId, scenario, createRapierSpatialQueries);
      const responses: WorkerResponse[] = [];
      const worker = new WorkerSession(
        (message) => responses.push(parseWorkerResponse(message)),
        createRapierSpatialQueries,
      );
      let sequence = 0;
      function send(payload: WorkerRequestPayload, now = 0) {
        const requestId = `structure-${++sequence}`;
        worker.receive({ schemaVersion: 1, requestId, messageKind: 'request', payload }, now);
        return responses.find((message) => message.requestId === requestId)?.payload;
      }
      const targetTick = 350;
      try {
        const initial = direct.observe('reed');
        const move = issue({ kind: 'move', destinationMeters: oppositeBank });
        direct.submit('reed', move);
        direct.advanceTicks(targetTick);
        send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
        send({ kind: 'submit-command', command: move });
        worker.pulse(150);
        expect(send({ kind: 'observe' }, 150)).toMatchObject({ observation: initial });
        send({ kind: 'set-rate', rate }, 150);
        let now = 150;
        let tick = 0;
        while (tick < targetTick && now < 12_500) {
          now += 5;
          worker.pulse(now);
          const message = responses.at(-1)?.payload;
          if (message?.kind === 'frame') tick = message.observation.tick;
        }
        expect(tick).toBe(targetTick);
        const observation = direct.observe('reed');
        expect(observation.structures?.[0]?.status).toBe('destroyed');
        expect(send({ kind: 'observe' }, now)).toMatchObject({ observation });
        if (rate === 1) {
          const trace = direct.exportTrace();
          const replayed = replayTrace(trace, createRapierSpatialQueries);
          try {
            expect(replayed.exportTrace()).toEqual(trace);
          } finally {
            replayed.dispose();
          }
        }
      } finally {
        worker.dispose();
        direct.dispose();
      }
    },
  );
});
