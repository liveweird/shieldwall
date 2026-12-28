import { beforeAll, describe, expect, it } from 'vitest';
import type {
  FactionObservation,
  GroundPointMeters,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createTerrainGateScenario,
  terrainGateOrders,
  type TerrainGateLayout,
} from '../../packages/simulation/src/terrainGateScenario.js';
import { createTerrainTrafficScenario } from '../../packages/simulation/src/terrainTrafficScenario.js';
import { findNarrowGates, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'terrain-gate-session-test';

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

function issueCrossingOrders(session: BattleSession) {
  for (const { groupId, destinationMeters } of terrainGateOrders()) {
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
}

function distance(left: PositionMeters, right: PositionMeters): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function memberPositions(observation: FactionObservation): ReadonlyMap<string, PositionMeters> {
  return new Map(
    observation.ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
  );
}

function arrived(observation: FactionObservation): boolean {
  return terrainGateOrders().every(
    ({ groupId }) =>
      observation.ownGroups.find((group) => group.groupId === groupId)?.movement?.status ===
      'arrived',
  );
}

function crossingPreview(
  observation: FactionObservation,
  groupId: string,
  destinationMeters: GroundPointMeters,
) {
  return calculateRoutePreview(observation, groupId, destinationMeters);
}

beforeAll(async () => initializeRapier());

describe('L08 terrain-defined gate integration', () => {
  it.each([
    ['narrow', true],
    ['wide', false],
  ] as const)(
    'keeps both authored orders and formations while crossing the %s shallows',
    (layout: TerrainGateLayout, expectsReservation: boolean) => {
      const session = new BattleSession(
        BATTLE_ID,
        createTerrainGateScenario(layout),
        createRapierSpatialQueries,
      );
      try {
        const gates = internals(session).physicalLayout.gates;
        expect(gates.every(({ key }) => key.startsWith('["terrain"'))).toBe(true);
        expect(gates.length > 0).toBe(expectsReservation);
        issueCrossingOrders(session);

        let sawReservation = false;
        let minimumSeparation = Number.POSITIVE_INFINITY;
        for (let tick = 0; tick < 3_600 && !arrived(session.observe('reed')); tick += 1) {
          session.advanceTicks(1);
          const observation = session.observe('reed');
          const positions = memberPositions(observation);
          const reeds = observation.ownEntities.map(({ entityId }) => positions.get(entityId)!);
          for (let first = 0; first < reeds.length; first += 1)
            for (let second = first + 1; second < reeds.length; second += 1)
              minimumSeparation = Math.min(
                minimumSeparation,
                distance(reeds[first], reeds[second]),
              );
          const reservations = internals(session).trafficReservations;
          if (reservations.length) {
            sawReservation = true;
            expect(reservations[0].gate.key).toContain('"terrain"');
            expect(
              new Set([reservations[0].winner.groupId, reservations[0].loser.groupId]),
            ).toEqual(new Set(terrainGateOrders().map(({ groupId }) => groupId)));
          }
        }

        const observation = session.observe('reed');
        expect(arrived(observation)).toBe(true);
        expect(sawReservation).toBe(expectsReservation);
        expect(minimumSeparation).toBeGreaterThanOrEqual(0.64 - 1e-8);
        for (const { groupId, destinationMeters } of terrainGateOrders()) {
          const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId)!;
          expect(group).toMatchObject({
            formation: { filesPerRank: 2 },
            activeOrder: { kind: 'move', destinationMeters },
            movement: { status: 'arrived', commandId: `cross-${groupId}` },
          });
          const positions = group.memberIds.map((entityId) =>
            observation.ownEntities.find((entity) => entity.entityId === entityId)!,
          );
          expect(distance(positions[0].positionMeters, positions[1].positionMeters)).toBeCloseTo(
            0.85,
            8,
          );
        }
        session.advanceTicks(1);
        expect(internals(session).trafficReservations).toEqual([]);
      } finally {
        session.dispose();
      }
    },
    20_000,
  );

  it('derives previews only from public terrain and invalidates the last-map cache on change', () => {
    const narrow = new BattleSession(
      BATTLE_ID,
      createTerrainGateScenario('narrow'),
      createRapierSpatialQueries,
    );
    const wide = new BattleSession(
      `${BATTLE_ID}-wide`,
      createTerrainGateScenario('wide'),
      createRapierSpatialQueries,
    );
    try {
      const narrowObservation = narrow.observe('reed');
      const order = terrainGateOrders()[0];
      const first = crossingPreview(narrowObservation, order.groupId, order.destinationMeters);
      expect(first?.kind).toBe('formation');
      expect(
        crossingPreview(structuredClone(narrowObservation), order.groupId, order.destinationMeters),
      ).toEqual(first);

      const wideObservation = wide.observe('reed');
      expect(crossingPreview(wideObservation, order.groupId, order.destinationMeters)?.kind).toBe(
        'formation',
      );
      const flooded = structuredClone(narrowObservation);
      flooded.terrain!.heightsMeters.fill(-2);
      flooded.terrain!.cells = flooded.terrain!.cells.map(() => ({
        surface: 'stone',
        waterSurfaceMeters: 0,
      }));
      expect(crossingPreview(flooded, order.groupId, order.destinationMeters)?.kind).toBe(
        'unreachable',
      );
      expect(crossingPreview(narrowObservation, order.groupId, order.destinationMeters)).toEqual(
        first,
      );
      expect(narrowObservation.obstacles).toEqual([]);
      expect(narrow.observe('hill').terrain).toEqual(narrowObservation.terrain);
    } finally {
      narrow.dispose();
      wide.dispose();
    }
  });

  it('leaves legacy terrain-traffic gate lists unchanged', () => {
    const scenario = createTerrainTrafficScenario('single');
    const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      expect(internals(session).physicalLayout.gates).toEqual(findNarrowGates(scenario.obstacles!));
    } finally {
      session.dispose();
    }
  });
});
