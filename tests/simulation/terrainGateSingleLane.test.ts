import { beforeAll, describe, expect, it } from 'vitest';
import type {
  FactionObservation,
  PositionMeters,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import {
  TERRAIN_GATES_RULESET_ID,
  TERRAIN_GATES_V2_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createTerrainGateScenario,
  terrainGateOrders,
} from '../../packages/simulation/src/terrainGateScenario.js';
import type { NarrowGate } from '../../packages/simulation/src/traffic.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'terrain-gate-single-lane-test';

interface TrafficInternals {
  readonly physicalLayout: { readonly gates: readonly NarrowGate[] };
  readonly trafficReservations: readonly {
    readonly gate: NarrowGate;
    readonly winner: { readonly groupId: string };
    readonly loser: { readonly groupId: string };
  }[];
}

function internals(session: BattleSession): TrafficInternals {
  return session as unknown as TrafficInternals;
}

function issueCrossingOrders(session: BattleSession): void {
  for (const { groupId, destinationMeters } of terrainGateOrders())
    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId: BATTLE_ID,
        commandId: `cross-${groupId}`,
        issuerFactionId: 'reed',
        groupId,
        groupRevision: 1,
        order: { kind: 'move', destinationMeters },
      }).status,
    ).toBe('accepted');
}

function allArrived(observation: FactionObservation): boolean {
  return terrainGateOrders().every(
    ({ groupId }) =>
      observation.ownGroups.find((group) => group.groupId === groupId)?.movement?.status ===
      'arrived',
  );
}

function separation(left: PositionMeters, right: PositionMeters): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

beforeAll(async () => initializeRapier());

describe('L08 single-center terrain gate integration', () => {
  it('serializes opposing two-person lines through the V2 single-center crossing', () => {
    const scenario = createTerrainGateScenario('single');
    expect(scenario.rulesetId).toBe(TERRAIN_GATES_V2_RULESET_ID);
    const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      const gates = internals(session).physicalLayout.gates;
      expect(gates).toHaveLength(1);
      expect(gates[0].key).toContain('"terrain"');

      const initial = session.observe('reed');
      for (const { groupId, destinationMeters } of terrainGateOrders())
        expect(calculateRoutePreview(initial, groupId, destinationMeters)).toBeDefined();

      issueCrossingOrders(session);
      let sawReservation = false;
      let minimumSeparation = Number.POSITIVE_INFINITY;
      for (let tick = 0; tick < 1_200 && !allArrived(session.observe('reed')); tick += 1) {
        session.advanceTicks(1);
        const entities = session.observe('reed').ownEntities;
        for (let first = 0; first < entities.length; first += 1)
          for (let second = first + 1; second < entities.length; second += 1)
            minimumSeparation = Math.min(
              minimumSeparation,
              separation(entities[first].positionMeters, entities[second].positionMeters),
            );
        const reservations = internals(session).trafficReservations;
        if (reservations.length > 0) {
          sawReservation = true;
          expect(reservations).toHaveLength(1);
          expect(new Set([reservations[0].winner.groupId, reservations[0].loser.groupId])).toEqual(
            new Set(terrainGateOrders().map(({ groupId }) => groupId)),
          );
        }
      }

      expect(sawReservation).toBe(true);
      const final = session.observe('reed');
      expect(allArrived(final)).toBe(true);
      expect(final.tick).toBeLessThan(1_200);
      expect(minimumSeparation).toBeGreaterThanOrEqual(0.64 - 1e-8);
      for (const { groupId } of terrainGateOrders()) {
        const group = final.ownGroups.find((candidate) => candidate.groupId === groupId)!;
        expect(group.formation).toMatchObject({ filesPerRank: 2 });
        const members = group.memberIds.map((entityId) =>
          final.ownEntities.find((entity) => entity.entityId === entityId)!,
        );
        expect(separation(members[0].positionMeters, members[1].positionMeters)).toBeCloseTo(
          0.85,
          8,
        );
      }
      session.advanceTicks(1);
      expect(internals(session).trafficReservations).toEqual([]);
    } finally {
      session.dispose();
    }
  }, 20_000);

  it('keeps the original terrain-gate ruleset on the multi-center detector policy', () => {
    const single = createTerrainGateScenario('single');
    const legacyPolicy: Scenario = { ...single, rulesetId: TERRAIN_GATES_RULESET_ID };
    const session = new BattleSession(BATTLE_ID, legacyPolicy, createRapierSpatialQueries);
    try {
      expect(internals(session).physicalLayout.gates).toEqual([]);
    } finally {
      session.dispose();
    }
  });
});
