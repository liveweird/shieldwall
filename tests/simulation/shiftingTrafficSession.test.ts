import { beforeAll, expect, it } from 'vitest';
import type { FactionObservation, HeadlessRun } from '../../packages/contracts/src/index.js';
import { shiftingTrafficRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';

const LEAD = 'reed-south-line';
const OPPOSING = 'reed-north-line';
const FOLLOWER = 'reed-south-followers';
const REINFORCEMENTS = 'reed-north-followers';

beforeAll(async () => initializeRapier());

function movement(observation: FactionObservation, groupId: string) {
  return observation.ownGroups.find((group) => group.groupId === groupId)!.movement!;
}

function positions(observation: FactionObservation, groupId: string) {
  const members = observation.ownGroups.find((group) => group.groupId === groupId)!.memberIds;
  return observation.ownEntities
    .filter(({ entityId }) => members.includes(entityId))
    .map(({ positionMeters }) => positionMeters);
}

function measure(run: HeadlessRun, verifyReplay = false) {
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internals = battle as unknown as {
      readonly physicalLayout: { readonly gates: readonly NarrowGate[] };
      readonly trafficReservations: readonly {
        readonly gate: NarrowGate;
        readonly winner: { readonly groupId: string };
        readonly resumeStartedTick?: number;
      }[];
    };
    const gate = internals.physicalLayout.gates.find(({ passage }) => passage)!;
    expect(gate).toBeDefined();
    const entered = new Set<string>();
    const winners = new Set<string>();
    let clearTick = 0;
    let resumeTick = 0;
    let oppositeClearTick = 0;
    let releaseTick = 0;
    let final = battle.observe('reed');
    let minimumSpacing = Number.POSITIVE_INFINITY;
    const commands = [...(run.commands ?? [])];
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      while (commands[0]?.receivedTick === tick) {
        const { command, boundFactionId } = commands.shift()!;
        expect(battle.submit(boundFactionId, command).status).toBe('accepted');
      }
      battle.advanceTicks(1);
      final = battle.observe('reed');
      const reservation = internals.trafficReservations.find((item) => item.gate === gate);
      if (reservation) winners.add(reservation.winner.groupId);
      const occupying = final.ownGroups.filter(({ groupId }) =>
        positions(final, groupId).some((point) => gateContainsPoint(gate, point)),
      );
      expect(occupying.length).toBeLessThanOrEqual(1);
      for (const { groupId } of occupying) entered.add(groupId);
      for (const [index, entity] of final.ownEntities.entries()) {
        for (const other of final.ownEntities.slice(index + 1)) {
          minimumSpacing = Math.min(
            minimumSpacing,
            Math.hypot(
              entity.positionMeters.x - other.positionMeters.x,
              entity.positionMeters.z - other.positionMeters.z,
            ),
          );
        }
      }
      if (
        !clearTick &&
        positions(final, LEAD).every(
          (point) => point[gate.lengthwise] >= gate.lengthwiseMax + CHARACTER_RADIUS_METERS,
        )
      )
        clearTick = final.tick;
      if (!resumeTick && reservation?.resumeStartedTick) resumeTick = reservation.resumeStartedTick;
      if (
        !oppositeClearTick &&
        positions(final, OPPOSING).every(
          (point) => point[gate.lengthwise] <= gate.lengthwiseMin - CHARACTER_RADIUS_METERS,
        )
      )
        oppositeClearTick = final.tick;
      if (!releaseTick && resumeTick && !reservation) releaseTick = final.tick;
      if (
        final.ownGroups.every(({ movement }) => movement?.status === 'arrived') &&
        commands.length === 0
      )
        break;
    }
    expect(final.ownGroups.every(({ movement }) => movement?.status === 'arrived')).toBe(true);
    expect(minimumSpacing).toBeGreaterThanOrEqual(2 * CHARACTER_RADIUS_METERS - 1e-8);
    if (verifyReplay) {
      const trace = battle.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    }
    return {
      clearTick,
      resumeTick,
      oppositeClearTick,
      releaseTick,
      leadArrival: movement(final, LEAD).changedTick,
      totalTicks: final.tick,
      entered: [...entered],
      winners: [...winners],
    };
  } finally {
    battle.dispose();
  }
}

it('hands off to the older opposite waiter after tail clearance, ahead of the same-side follower', () => {
  const baseline = measure(shiftingTrafficRun('arrival'), true);
  const tail = measure(shiftingTrafficRun('tail'), true);

  expect(baseline.resumeTick).toBe(baseline.leadArrival + 1);
  expect(tail.resumeTick).toBe(tail.clearTick + 1);
  expect(tail.releaseTick).toBe(tail.oppositeClearTick + 1);
  expect(tail.resumeTick).toBeLessThan(tail.leadArrival);
  expect(tail.totalTicks).toBeLessThan(baseline.totalTicks);
  expect(tail.entered).toEqual([LEAD, OPPOSING, FOLLOWER]);
}, 20_000);

it('serves the older queued direction first when two new orders contend', () => {
  const run = shiftingTrafficRun('tail');
  const source = run.scenario.groups.find(({ groupId }) => groupId === OPPOSING)!;
  const members = source.memberIds.map((id, index) => {
    const entity = run.scenario.entities.find(({ entityId }) => entityId === id)!;
    return {
      ...entity,
      entityId: `${REINFORCEMENTS}-${index + 1}`,
      positionMeters: { x: 8.4 + (index ? 0.425 : -0.425), y: 0, z: 8.5 },
    };
  });
  run.scenario.entities.push(...members);
  run.scenario.groups.push({
    ...source,
    groupId: REINFORCEMENTS,
    memberIds: members.map(({ entityId }) => entityId),
  });
  run.commands!.push({
    receivedTick: 80,
    boundFactionId: 'reed',
    command: {
      schemaVersion: 1,
      battleId: run.battleId,
      commandId: 'reinforce-crossing',
      issuerFactionId: 'reed',
      groupId: REINFORCEMENTS,
      groupRevision: 1,
      order: { kind: 'move', destinationMeters: { x: -7, z: -13.5 } },
    },
  });
  const result = measure(run, true);
  expect(result.winners).toEqual([LEAD, FOLLOWER]);
  expect(result.entered).toEqual([LEAD, OPPOSING, FOLLOWER, REINFORCEMENTS]);
}, 20_000);

it('retains the V4 claim when the leading move is replaced by a hold inside the ford', () => {
  const run = shiftingTrafficRun('tail');
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internals = battle as unknown as {
      readonly physicalLayout: { readonly gates: readonly NarrowGate[] };
      readonly trafficReservations: readonly { readonly resumeStartedTick?: number }[];
    };
    const gate = internals.physicalLayout.gates.find(({ passage }) => passage)!;
    for (const { command, boundFactionId, receivedTick } of run.commands!) {
      battle.advanceTicks(receivedTick - battle.tick);
      expect(battle.submit(boundFactionId, command).status).toBe('accepted');
    }
    const inPassage = (id: string) =>
      positions(battle.observe('reed'), id).some((point) => gateContainsPoint(gate, point));
    for (let tick = 0; tick < 500 && !inPassage(LEAD); tick += 1) battle.advanceTicks(1);
    expect(inPassage(LEAD)).toBe(true);
    const claim = internals.trafficReservations[0];
    expect(claim).toBeDefined();
    expect(
      battle.submit('reed', {
        schemaVersion: 1,
        battleId: run.battleId,
        commandId: 'hold-before-tail-clears',
        issuerFactionId: 'reed',
        groupId: LEAD,
        groupRevision: 1,
        order: { kind: 'hold' },
      }).status,
    ).toBe('accepted');
    battle.advanceTicks(60);
    expect(movement(battle.observe('reed'), LEAD).status).toBe('holding');
    expect(inPassage(LEAD)).toBe(true);
    expect(inPassage(OPPOSING)).toBe(false);
    expect(inPassage(FOLLOWER)).toBe(false);
    expect(internals.trafficReservations).toContain(claim);
    expect(claim.resumeStartedTick).toBeUndefined();
  } finally {
    battle.dispose();
  }
});
