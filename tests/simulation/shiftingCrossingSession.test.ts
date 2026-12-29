import { beforeAll, describe, expect, it } from 'vitest';
import {
  ContractError,
  parseScenario,
  type FactionObservation,
  type HeadlessRun,
} from '../../packages/contracts/src/index.js';
import { shiftingCrossingRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';

function internals(session: BattleSession) {
  return session as unknown as {
    readonly physicalLayout: {
      readonly gates: readonly NarrowGate[];
      readonly navigation: TerrainNavigation;
    };
    readonly trafficReservations: readonly {
      readonly gate: NarrowGate;
      readonly winner: { readonly groupId: string };
      readonly loser: { readonly groupId: string };
    }[];
  };
}

function submit(session: BattleSession, run: HeadlessRun): void {
  for (const { boundFactionId, command } of run.commands ?? []) {
    expect(session.submit(boundFactionId, command).status).toBe('accepted');
  }
}

function allArrived(observation: FactionObservation): boolean {
  return observation.ownGroups.every(({ movement }) => movement?.status === 'arrived');
}

beforeAll(async () => initializeRapier());

describe('L08 shifting crossing movement and traffic', () => {
  it('requires terrain for v3 scenarios at the contract boundary', () => {
    const { terrain, ...input } = shiftingCrossingRun().scenario;
    expect(terrain).toBeDefined();
    expect(() => parseScenario(input)).toThrow(ContractError);
  });

  it('uses a swept route no costlier than the checked spine in both directions', () => {
    for (const layout of ['shifting', 'straight', 'blocked'] as const) {
      const run = shiftingCrossingRun(layout);
      const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
      try {
        const { gates, navigation } = internals(session).physicalLayout;
        const passage = gates.find((gate) => gate.passage)?.passage;
        const low = { x: layout === 'straight' ? 0.5 : -3.5, z: -7.5 };
        const high = { x: layout === 'straight' ? 0.5 : 4.5, z: 7.5 };
        const offsets = [{ x: 0, z: 0 }];
        const forward = navigation.route(low, high, offsets);
        const reverse = navigation.route(high, low, offsets);
        if (layout === 'shifting') {
          expect(passage).toBeDefined();
          const terrain = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
          const checkedCost = (start: typeof low, route: readonly (typeof low)[]) =>
            route.reduce((sum, to, index) => {
              const from = index ? route[index - 1] : start;
              const sweep = terrain.inspectSweep({ from, to }, INFANTRY_TRAVERSAL_PROFILE);
              expect(sweep.traversable).toBe(true);
              return sum + sweep.travelCostMeters;
            }, 0);
          expect(forward?.at(-1)).toEqual(high);
          expect(reverse?.at(-1)).toEqual(low);
          expect(checkedCost(low, forward!)).toBeLessThanOrEqual(
            checkedCost(low, [...passage!.pathMeters, high]) + 1e-8,
          );
          expect(checkedCost(high, reverse!)).toBeLessThanOrEqual(
            checkedCost(high, [...passage!.pathMeters].reverse().concat(low)) + 1e-8,
          );
        } else if (layout === 'straight') {
          expect(gates.some(({ passage: geometry }) => !geometry)).toBe(true);
          expect(passage).toBeUndefined();
          expect(forward).toBeDefined();
          expect(reverse).toBeDefined();
        } else {
          expect(passage).toBeUndefined();
          expect(forward).toBeUndefined();
          expect(reverse).toBeUndefined();
        }
      } finally {
        session.dispose();
      }
    }
  });

  it('serializes the opposing lines without overlap or teleport and replays exactly', () => {
    const run = shiftingCrossingRun();
    const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
    try {
      submit(session, run);
      const gate = internals(session).physicalLayout.gates.find(({ passage }) => passage)!;
      expect(gate).toBeDefined();
      const model = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
      let previous = session.observe('reed');
      let reservationSeen = false;
      const crossed = new Set<string>();
      for (let tick = 0; tick < run.finalTick && !allArrived(previous); tick += 1) {
        session.advanceTicks(1);
        const current = session.observe('reed');
        const occupiedGroups = current.ownGroups.filter(({ memberIds }) =>
          current.ownEntities.some(
            ({ entityId, positionMeters }) =>
              memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
          ),
        );
        expect(occupiedGroups.length).toBeLessThanOrEqual(1);
        for (const { groupId } of occupiedGroups) crossed.add(groupId);
        const reservations = internals(session).trafficReservations;
        if (reservations.some((reservation) => reservation.gate === gate)) reservationSeen = true;
        if (occupiedGroups.length > 0) expect(reservations.some((r) => r.gate === gate)).toBe(true);
        for (const [index, entity] of current.ownEntities.entries()) {
          const from = previous.ownEntities[index].positionMeters;
          const to = entity.positionMeters;
          expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThanOrEqual(0.2);
          expect(model.inspectSweep({ from, to }, INFANTRY_TRAVERSAL_PROFILE).traversable).toBe(
            true,
          );
          for (const other of current.ownEntities.slice(index + 1)) {
            const point = other.positionMeters;
            expect(Math.hypot(to.x - point.x, to.z - point.z)).toBeGreaterThanOrEqual(0.64 - 1e-8);
          }
        }
        previous = current;
      }
      expect(reservationSeen).toBe(true);
      expect(crossed).toEqual(new Set(['reed-north-line', 'reed-south-line']));
      expect(allArrived(previous)).toBe(true);
      session.advanceTicks(1);
      expect(internals(session).trafficReservations).toEqual([]);

      const trace = session.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
        expect(replayed.observe('reed')).toEqual(session.observe('reed'));
      } finally {
        replayed.dispose();
      }
    } finally {
      session.dispose();
    }
  }, 20_000);

  it('keeps the passage claimed when the leading group halts inside', () => {
    const run = shiftingCrossingRun();
    const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
    try {
      submit(session, run);
      session.advanceTicks(1);
      const reservation = internals(session).trafficReservations.find(({ gate }) => gate.passage)!;
      expect(reservation).toBeDefined();
      const { gate, winner, loser } = reservation;
      const inside = (groupId: string) => {
        const observation = session.observe('reed');
        const members = observation.ownGroups.find((group) => group.groupId === groupId)!.memberIds;
        return observation.ownEntities.some(
          ({ entityId, positionMeters }) =>
            members.includes(entityId) && gateContainsPoint(gate, positionMeters),
        );
      };
      for (let tick = 0; tick < run.finalTick / 2 && !inside(winner.groupId); tick += 1)
        session.advanceTicks(1);
      expect(inside(winner.groupId)).toBe(true);
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          battleId: run.battleId,
          commandId: 'halt-in-shifting-passage',
          issuerFactionId: 'reed',
          groupId: winner.groupId,
          groupRevision: 1,
          order: { kind: 'hold' },
        }).status,
      ).toBe('accepted');
      session.advanceTicks(40);
      expect(inside(winner.groupId)).toBe(true);
      expect(inside(loser.groupId)).toBe(false);
      expect(internals(session).trafficReservations).toContain(reservation);
    } finally {
      session.dispose();
    }
  });

  it.each(['hold', 'move'] as const)(
    'stops applying the losing move reservation after a replacement %s',
    (kind) => {
      const run = shiftingCrossingRun();
      const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
      try {
        submit(session, run);
        session.advanceTicks(1);
        const reservation = internals(session).trafficReservations.find(
          ({ gate }) => gate.passage,
        )!;
        const { gate, winner, loser } = reservation;
        const positions = (groupId: string) => {
          const observation = session.observe('reed');
          const members = observation.ownGroups.find(
            (group) => group.groupId === groupId,
          )!.memberIds;
          return observation.ownEntities
            .filter(({ entityId }) => members.includes(entityId))
            .map(({ positionMeters }) => positionMeters);
        };
        const winnerInside = () =>
          positions(winner.groupId).some((point) => gateContainsPoint(gate, point));
        for (let tick = 0; tick < 600 && !winnerInside(); tick += 1) session.advanceTicks(1);
        expect(winnerInside()).toBe(true);
        const before = positions(loser.groupId);
        const destinationMeters = {
          x: (before[0].x + before[1].x) / 2 + 0.25,
          z: (before[0].z + before[1].z) / 2,
        };
        expect(
          session.submit('reed', {
            schemaVersion: 1,
            battleId: run.battleId,
            commandId: 'replace-yielding-move',
            issuerFactionId: 'reed',
            groupId: loser.groupId,
            groupRevision: 1,
            order: kind === 'hold' ? { kind } : { kind, destinationMeters },
          }).status,
        ).toBe('accepted');
        session.advanceTicks(12);
        const after = positions(loser.groupId);
        const group = session
          .observe('reed')
          .ownGroups.find(({ groupId }) => groupId === loser.groupId)!;
        expect(group.movement).toMatchObject({
          commandId: 'replace-yielding-move',
          status: kind === 'hold' ? 'holding' : 'arrived',
        });
        expect(winnerInside()).toBe(true);
        expect(internals(session).trafficReservations).toContain(reservation);
        if (kind === 'hold') expect(after).toEqual(before);
        else expect(after[0].x - before[0].x).toBeCloseTo(0.25, 8);
      } finally {
        session.dispose();
      }
    },
  );

  it('does not use a concealed opponent position to plan friendly transit', () => {
    const run = shiftingCrossingRun();
    const altered = structuredClone(run);
    altered.scenario.entities.find(({ factionId }) => factionId === 'hill')!.positionMeters.z = 9;
    const sessions = [run, altered].map(
      (input) => new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries),
    );
    try {
      for (const session of sessions) {
        expect(session.observe('reed').enemyContacts).toEqual([]);
        submit(session, run);
        session.advanceTicks(60);
      }
      expect(sessions[0].observe('reed')).toEqual(sessions[1].observe('reed'));
    } finally {
      for (const session of sessions) session.dispose();
    }
  });
});
