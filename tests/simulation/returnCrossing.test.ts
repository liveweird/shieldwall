import { beforeAll, describe, expect, it } from 'vitest';
import type { GroundPointMeters } from '../../packages/contracts/src/index.js';
import { returnCrossingRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import {
  gateContainsPoint,
  gateEntriesOnRoutes,
  routesTouchGates,
  type NarrowGate,
} from '../../packages/simulation/src/traffic.js';

beforeAll(async () => {
  await initializeRapier();
});

const west = 'reed-west-return';
const east = 'reed-east-return';

interface GroupView {
  groupId: string;
}

interface TrafficState {
  physicalLayout: { gates: NarrowGate[] };
  trafficReservations: {
    winner: GroupView;
    loser: GroupView;
    occupiedGates?: NarrowGate[];
    claimedGateKeys?: Set<string>;
    resumeStartedTick?: number;
  }[];
  groups: Map<string, GroupView>;
  checkedTrafficRoutes(group: GroupView): readonly (readonly GroundPointMeters[])[];
}

function exercise(routeAware: boolean, eastFirst = false) {
  const run = returnCrossingRun(routeAware, eastFirst);
  const preferred = eastFirst ? east : west;
  const yielding = eastFirst ? west : east;
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internal = session as unknown as TrafficState;
    const gates = internal.physicalLayout.gates;
    expect(gates).toHaveLength(2);
    expect(gates.every(({ passage }) => passage)).toBe(true);
    const model = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
    const entered = gates.map(() => new Map<string, number>());
    const cleared = new Map<string, number>();
    const arrival = new Map<string, number>();
    let handoff: number | undefined;
    let claimCount = 0;
    let peakOccupants = 0;
    let previous = session.observe('reed');

    for (let tick = 0; tick < run.finalTick; tick += 1) {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      session.advanceTicks(1);
      const view = session.observe('reed');
      if (tick === 0) {
        const first = internal.groups.get(preferred)!;
        const entries = gateEntriesOnRoutes(internal.checkedTrafficRoutes(first), gates);
        expect(entries.map(({ direction }) => direction)).toEqual([1, -1]);
        expect(entries[0].gate.key).toBe(gates[eastFirst ? 1 : 0].key);
        expect(entries[1].gate.key).toBe(gates[eastFirst ? 0 : 1].key);
      }
      const sweeps = view.ownEntities.map(({ positionMeters }, index) => ({
        from: previous.ownEntities[index].positionMeters,
        to: positionMeters,
      }));
      for (const [index, sweep] of sweeps.entries()) {
        const { from, to } = sweep;
        const travelled = Math.hypot(to.x - from.x, to.z - from.z);
        expect(travelled).toBeLessThan(0.2);
        if (travelled > 0)
          expect(model.inspectSweep(sweep, INFANTRY_TRAVERSAL_PROFILE).traversable).toBe(true);
        for (const other of sweeps.slice(index + 1))
          expect(segmentsWithinDistance(sweep, other, CHARACTER_RADIUS_METERS * 2 - 1e-8)).toBe(
            false,
          );
      }
      previous = view;
      const inside = new Set<string>();
      for (const [index, gate] of gates.entries()) {
        const inGate = view.ownGroups.filter(({ memberIds }) =>
          view.ownEntities.some(
            ({ entityId, positionMeters }) =>
              memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
          ),
        );
        peakOccupants = Math.max(peakOccupants, inGate.length);
        for (const { groupId } of inGate) {
          inside.add(groupId);
          if (!entered[index].has(groupId)) entered[index].set(groupId, view.tick);
        }
      }
      for (const { groupId, movement } of view.ownGroups) {
        if (movement?.status === 'arrived' && !arrival.has(groupId))
          arrival.set(groupId, view.tick);
        if (
          entered.every((gate) => gate.has(groupId)) &&
          !inside.has(groupId) &&
          !cleared.has(groupId)
        )
          cleared.set(groupId, view.tick);
      }
      for (const claim of internal.trafficReservations) {
        claimCount = Math.max(claimCount, claim.claimedGateKeys?.size ?? 0);
        if (routeAware) {
          expect(claim.winner.groupId).toBe(preferred);
          expect(claim.loser.groupId).toBe(yielding);
          if (claim.resumeStartedTick !== undefined && handoff === undefined) {
            handoff = claim.resumeStartedTick;
            expect(inside.has(preferred)).toBe(false);
            expect(
              routesTouchGates(
                internal.checkedTrafficRoutes(internal.groups.get(preferred)!),
                claim.occupiedGates!,
              ),
            ).toBe(false);
          }
        }
      }
      if (arrival.size === 2) break;
    }
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return { previous, entered, cleared, arrival, peakOccupants, claimCount, handoff };
  } finally {
    session.dispose();
  }
}

describe('L08 route-aware return traffic', () => {
  it.each([false, true])(
    'gives both necks to the older order, then hands off after its tail clears (east first: %s)',
    (eastFirst) => {
      const preferred = eastFirst ? east : west;
      const yielding = eastFirst ? west : east;
      const result = exercise(true, eastFirst);
      expect(result.claimCount).toBe(2);
      expect(result.peakOccupants).toBe(1);
      expect(result.arrival.size).toBe(2);
      for (const gate of result.entered) {
        expect(gate.get(preferred)).toBeLessThan(gate.get(yielding)!);
        expect(gate.get(yielding)).toBeGreaterThan(result.handoff!);
      }
      expect(result.handoff).toBe(result.cleared.get(preferred)! + 1);
      expect(result.handoff).toBeLessThan(result.arrival.get(preferred)!);
    },
    20_000,
  );

  it('preserves the matched V7 deadlock on the same pair of known physical routes', () => {
    const result = exercise(false);
    expect(result.claimCount).toBe(0);
    expect(result.arrival.size).toBe(0);
    expect(result.entered[0].has(west)).toBe(true);
    expect(result.entered[1].has(east)).toBe(true);
    expect(result.previous.ownGroups.every(({ movement }) => movement?.status === 'blocked')).toBe(
      true,
    );
  }, 20_000);
});
