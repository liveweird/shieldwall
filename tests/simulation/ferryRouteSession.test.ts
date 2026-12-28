import { beforeAll, describe, expect, it } from 'vitest';
import {
  ContractError,
  type Command,
  type LivingEntity,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createFerryCargoScenario,
  FERRY_CARGO_ID,
} from '../../packages/simulation/src/ferryCargoScenario.js';
import {
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_NORTH_LANDING_ID,
} from '../../packages/simulation/src/ferryScenario.js';
import {
  createFerryRouteScenario,
  FERRY_ROUTE_WAYPOINTS,
} from '../../packages/simulation/src/ferryRouteScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function session(battleId: string, scenario: Scenario): BattleSession {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function command(battleId: string, commandId: string, order: Command['order']): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId: FERRY_CREW_ID,
    groupRevision: 1,
    order,
  };
}

function stageCrew(scenario: Scenario): void {
  const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
  const slots = scenario.waterTransport!.landings[0].shoreSlotsMeters;
  crew.memberIds.forEach((id, index) => {
    scenario.entities.find(({ entityId }) => entityId === id)!.positionMeters = {
      ...slots[index],
    };
  });
}

function boardAndLoad(battle: BattleSession): void {
  battle.submit(
    'reed',
    command(battle.battleId, 'board-route', { kind: 'board-ferry', vesselId: FERRY_ID }),
  );
  battle.advanceTicks(31);
  battle.submit(
    'reed',
    command(battle.battleId, 'load-route', {
      kind: 'load-ferry-cargo',
      vesselId: FERRY_ID,
      cargoId: FERRY_CARGO_ID,
    }),
  );
  battle.advanceTicks(31);
}

describe('ferry route authority', () => {
  it.each([
    [
      'coincident points',
      (scenario: Scenario) => {
        scenario.waterTransport!.corridors[0].waypointsMeters = [
          { ...FERRY_ROUTE_WAYPOINTS[0] },
          { ...FERRY_ROUTE_WAYPOINTS[0] },
        ];
      },
    ],
    [
      'waypoint at a berth',
      (scenario: Scenario) => {
        scenario.waterTransport!.corridors[0].waypointsMeters![0] = {
          ...scenario.waterTransport!.landings[0].berthPositionMeters,
        };
      },
    ],
    [
      'waypoint off the water surface',
      (scenario: Scenario) => {
        scenario.waterTransport!.corridors[0].waypointsMeters![0] = {
          ...FERRY_ROUTE_WAYPOINTS[0],
          y: 0.25,
        };
      },
    ],
  ] as const)('rejects invalid authored route geometry: %s', (_label, mutate) => {
    const scenario = createFerryRouteScenario();
    mutate(scenario);
    expect(() => session('invalid-ferry-route', scenario)).toThrow(ContractError);
  });

  it('holds before an occupied waypoint turn envelope and retries without losing its leg', () => {
    const scenario = createFerryRouteScenario();
    stageCrew(scenario);
    const battle = session('occupied-ferry-turn', scenario);
    try {
      boardAndLoad(battle);
      const internals = battle as unknown as { entityById: Map<string, LivingEntity> };
      const observer = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
      internals.entityById.get(observer.entityId)!.positionMeters = {
        x: FERRY_ROUTE_WAYPOINTS[0].x + 2.5,
        y: FERRY_ROUTE_WAYPOINTS[0].y,
        z: FERRY_ROUTE_WAYPOINTS[0].z + 2.5,
      };
      battle.submit(
        'reed',
        command(battle.battleId, 'cross-route', {
          kind: 'cross-ferry',
          vesselId: FERRY_ID,
          landingId: FERRY_NORTH_LANDING_ID,
        }),
      );
      for (let ticks = 0; ticks < 150; ticks += 1) {
        battle.advanceTicks(1);
        if (battle.exportTrace().finalFerries![0].phase === 'blocked') break;
      }
      const blocked = battle.exportTrace().finalFerries![0];
      expect(blocked).toMatchObject({ phase: 'blocked', routeLegIndex: 1 });
      expect(blocked.positionMeters).not.toEqual(FERRY_ROUTE_WAYPOINTS[0]);

      internals.entityById.get(observer.entityId)!.positionMeters = { ...observer.positionMeters };
      battle.advanceTicks(1);
      expect(battle.exportTrace().finalFerries![0]).toMatchObject({
        phase: 'crossing',
        routeLegIndex: 2,
        positionMeters: FERRY_ROUTE_WAYPOINTS[0],
        speedMetersPerSecond: 0,
      });
    } finally {
      battle.dispose();
    }
  });

  it('keeps the previous cargo ruleset valid without authored route points', () => {
    const scenario = createFerryCargoScenario();
    const battle = session('direct-cargo-compatibility', scenario);
    try {
      expect(battle.exportTrace().finalFerries?.[0].routeLegIndex).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });
});
