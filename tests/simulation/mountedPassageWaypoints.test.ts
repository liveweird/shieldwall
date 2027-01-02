import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type AnimalReplayState,
  type CommandOrder,
} from '../../packages/contracts/src/index.js';
import {
  createMountedPassageScenario,
  createMountedPassageWaypointsScenario,
  MOUNTED_PASSAGE_RIDERS,
  type MountedPassageCase,
} from '../../packages/simulation/src/mountedPassageScenario.js';
import type { AnimalSystem } from '../../packages/simulation/src/animals.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { distanceSquared, segmentsWithinDistance } from '../../packages/simulation/src/spatial.js';

const battleId = 'mounted-passage-waypoints';
const [south, north] = MOUNTED_PASSAGE_RIDERS;
const bank = { x: -4, z: 9 };
const removed = { x: -7, z: 9 };
const ref = (commandId: string) => ({ commandId, index: 0 });

beforeAll(initializeRapier);

function battle(control?: MountedPassageCase, legacy = false) {
  const scenario = legacy
    ? createMountedPassageScenario(control)
    : createMountedPassageWaypointsScenario(control);
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function submit(
  session: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId: string = south.groupId,
) {
  return session.submit('reed', {
    schemaVersion: 1,
    battleId,
    issuerFactionId: 'reed',
    commandId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function seat(session: BattleSession) {
  for (const { groupId, riderId, horseId } of MOUNTED_PASSAGE_RIDERS) {
    expect(
      submit(
        session,
        `mount-${groupId}`,
        { kind: 'mount', riderEntityId: riderId, horseEntityId: horseId },
        groupId,
      ).status,
    ).toBe('accepted');
  }
  session.advanceTicks(50);
  expect(session.observe('reed').mounts?.map(({ phase }) => phase)).toEqual(['mounted', 'mounted']);
}

function group(session: BattleSession, groupId: string = south.groupId) {
  return session.observe('reed', false, true).ownGroups.find((entry) => entry.groupId === groupId)!;
}

function internal(session: BattleSession) {
  return session as unknown as {
    animals: Pick<AnimalSystem, 'injure'> & { states: readonly AnimalReplayState[] };
    mountedPassageTraffic: { claims: ReadonlyMap<string, { winnerCommandId: string }> };
  };
}

function exactReplay(session: BattleSession) {
  const trace = session.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

it('takes both remaining stops in order and separates two horses crossing in opposite directions', () => {
  const session = battle();
  try {
    seat(session);
    expect(
      submit(session, 'cross-south', { kind: 'queue-waypoint', waypoint: south.destinationMeters })
        .status,
    ).toBe('accepted');
    expect(submit(session, 'discard', { kind: 'queue-waypoint', waypoint: removed }).status).toBe(
      'accepted',
    );
    expect(submit(session, 'bank', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
      'accepted',
    );
    expect(
      submit(session, 'remove-discard', { kind: 'remove-waypoint', target: ref('discard') }).status,
    ).toBe('accepted');
    expect(session.advanceTicks(6)).toMatchObject([
      { commandId: 'cross-south', status: 'executed' },
      { commandId: 'discard', status: 'executed' },
      { commandId: 'bank', status: 'executed' },
      { commandId: 'remove-discard', status: 'executed' },
    ]);
    expect(
      parseFactionObservation(session.observe('reed', false, true)).ownGroups.find(
        ({ groupId }) => groupId === south.groupId,
      )?.moveWaypointRefs,
    ).toEqual([ref('cross-south'), ref('bank')]);
    expect(
      submit(
        session,
        'cross-north',
        { kind: 'queue-waypoint', waypoint: north.destinationMeters },
        north.groupId,
      ).status,
    ).toBe('accepted');
    let changedLeg = false;
    let usedClaim = false;
    let checkedDeepDismount = false;
    let previous = internal(session).animals.states;
    for (let attempt = 0; attempt < 1200; attempt++) {
      session.advanceTicks(1);
      const current = internal(session).animals.states;
      const sweeps = current.map(({ positionMeters }, index) => ({
        from: previous[index].positionMeters,
        to: positionMeters,
      }));
      expect(segmentsWithinDistance(sweeps[0], sweeps[1], 2.44 - 1e-8)).toBe(false);
      previous = current;
      const southHorse = current.find(({ entityId }) => entityId === south.horseId)!;
      if (!checkedDeepDismount && southHorse.positionMeters.y < -0.7) {
        expect(
          submit(session, 'deep-dismount', { kind: 'dismount', riderEntityId: south.riderId }),
        ).toMatchObject({ status: 'rejected', reason: 'mount-unavailable' });
        checkedDeepDismount = true;
      }
      if (
        internal(session).mountedPassageTraffic.claims.get('reed')?.winnerCommandId ===
        'cross-south'
      )
        usedClaim = true;
      const route = group(session);
      if (
        !changedLeg &&
        route.activeOrder.kind === 'move' &&
        route.activeOrder.destinationMeters.x === bank.x
      ) {
        expect(
          distanceSquared(
            current.find(({ entityId }) => entityId === south.horseId)!.positionMeters,
            south.destinationMeters,
          ),
        ).toBeLessThanOrEqual(0.12 ** 2);
        expect(route.movement).toMatchObject({ commandId: 'cross-south' });
        expect(route.moveWaypointRefs).toEqual([ref('bank')]);
        changedLeg = true;
      }
      if (
        route.movement?.status === 'arrived' &&
        group(session, north.groupId).movement?.status === 'arrived'
      )
        break;
    }
    expect(usedClaim).toBe(true);
    expect(checkedDeepDismount).toBe(true);
    expect(changedLeg).toBe(true);
    expect(group(session).movement).toMatchObject({ status: 'arrived', commandId: 'cross-south' });
    expect(group(session, north.groupId).movement?.status).toBe('arrived');
    expect(
      distanceSquared(
        internal(session).animals.states.find(({ entityId }) => entityId === south.horseId)!
          .positionMeters,
        bank,
      ),
    ).toBeLessThanOrEqual(0.12 ** 2);
    exactReplay(session);
  } finally {
    session.dispose();
  }
}, 20_000);

it('keeps deep ford crossings blocked without a claim and rejects a submerged destination', () => {
  const session = battle('deep');
  try {
    seat(session);
    expect(
      submit(session, 'impassable', { kind: 'queue-waypoint', waypoint: { x: 1, z: 0 } }),
    ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
    expect(
      submit(session, 'cross-south', { kind: 'queue-waypoint', waypoint: south.destinationMeters })
        .status,
    ).toBe('accepted');
    expect(
      submit(
        session,
        'cross-north',
        { kind: 'queue-waypoint', waypoint: north.destinationMeters },
        north.groupId,
      ).status,
    ).toBe('accepted');
    session.advanceTicks(100);
    expect(internal(session).mountedPassageTraffic.claims.size).toBe(0);
    expect(group(session).movement).toMatchObject({ status: 'blocked', reason: 'no-route' });
    expect(group(session).moveWaypointRefs).toEqual([ref('cross-south')]);
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('keeps mounted edits unavailable in the legacy passage and rejects incompatible v11 requests', () => {
  const legacy = battle(undefined, true);
  const enabled = battle();
  try {
    seat(legacy);
    seat(enabled);
    expect(
      submit(legacy, 'append', { kind: 'queue-waypoint', waypoint: south.destinationMeters }),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    const incompatible: CommandOrder[] = [
      { kind: 'queue-attack', targetEntityId: 'hill-sentry-1' },
      { kind: 'queue-waypoint', waypoint: { ...bank, facingRadians: 0 } },
      { kind: 'queue-waypoint', waypoint: { ...bank, surfaceId: 'ground' } },
      { kind: 'move', destinationMeters: bank, remainingWaypointsMeters: [removed] },
      { kind: 'move', destinationMeters: bank, destinationFacingRadians: 0 },
    ];
    for (const [index, order] of incompatible.entries()) {
      expect(submit(enabled, `incompatible-${index}`, order)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
    }
    expect(
      submit(enabled, 'outside', { kind: 'queue-waypoint', waypoint: { x: 40, z: 40 } }),
    ).toMatchObject({ status: 'rejected', reason: 'outside-arena' });
    for (let index = 0; index < 8; index++) {
      expect(
        submit(enabled, `stop-${index}`, { kind: 'queue-waypoint', waypoint: bank }).status,
      ).toBe('accepted');
    }
    expect(submit(enabled, 'overflow', { kind: 'queue-waypoint', waypoint: bank })).toMatchObject({
      status: 'rejected',
      reason: 'waypoint-queue-full',
    });
    enabled.advanceTicks(1);
    expect(group(enabled).moveWaypointRefs).toHaveLength(8);
  } finally {
    legacy.dispose();
    enabled.dispose();
  }
});

it('replaces a queue with Hold or Move and clears any route when the rider dismounts', () => {
  const session = battle();
  try {
    seat(session);
    const start = { x: -5, z: -9 };
    const queue = () => ({ kind: 'queue-waypoint', waypoint: start }) as const;
    expect(submit(session, 'first', queue()).status).toBe('accepted');
    expect(submit(session, 'second', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
      'accepted',
    );
    session.advanceTicks(1);
    expect(submit(session, 'pause', { kind: 'hold' }).status).toBe('accepted');
    session.advanceTicks(1);
    expect(group(session)).toMatchObject({ activeOrder: { kind: 'hold' } });
    expect(group(session).moveWaypointRefs).toBeUndefined();
    expect(submit(session, 'new-queue', queue()).status).toBe('accepted');
    expect(submit(session, 'direct', { kind: 'move', destinationMeters: start }).status).toBe(
      'accepted',
    );
    session.advanceTicks(1);
    expect(group(session).moveWaypointRefs).toEqual([ref('direct')]);
    expect(submit(session, 'append', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
      'accepted',
    );
    session.advanceTicks(1);
    expect(submit(session, 'land', { kind: 'dismount', riderEntityId: south.riderId }).status).toBe(
      'accepted',
    );
    session.advanceTicks(40);
    expect(
      session.observe('reed').mounts?.some(({ riderEntityId }) => riderEntityId === south.riderId),
    ).toBe(false);
    expect(group(session)).toMatchObject({ activeOrder: { kind: 'hold' } });
    expect(group(session).moveWaypointRefs).toBeUndefined();
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('promotes a same-tick active stop removal and blocks append during pending and active Charge', () => {
  const session = battle();
  try {
    seat(session);
    expect(
      submit(session, 'planned-crossing', {
        kind: 'queue-waypoint',
        waypoint: south.destinationMeters,
      }).status,
    ).toBe('accepted');
    const nearBank = { x: -5, z: -9 };
    expect(
      submit(session, 'stay-on-bank', { kind: 'queue-waypoint', waypoint: nearBank }).status,
    ).toBe('accepted');
    expect(
      submit(session, 'remove-first', { kind: 'remove-waypoint', target: ref('planned-crossing') })
        .status,
    ).toBe('accepted');
    session.advanceTicks(1);
    expect(group(session)).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: nearBank },
      movement: { commandId: 'planned-crossing' },
      moveWaypointRefs: [ref('stay-on-bank')],
    });
    expect(
      submit(session, 'charge', {
        kind: 'move',
        style: 'charge',
        destinationMeters: south.destinationMeters,
      }).status,
    ).toBe('accepted');
    expect(
      submit(session, 'pending-charge-append', { kind: 'queue-waypoint', waypoint: bank }),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    session.advanceTicks(1);
    expect(group(session)).toMatchObject({ activeOrder: { kind: 'move', style: 'charge' } });
    expect(group(session).moveWaypointRefs).toBeUndefined();
    expect(
      submit(session, 'active-charge-append', { kind: 'queue-waypoint', waypoint: bank }),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('clears the queue on an immediate forced detach on the dry bank', () => {
  const session = battle();
  try {
    seat(session);
    expect(
      submit(session, 'cross', { kind: 'queue-waypoint', waypoint: south.destinationMeters })
        .status,
    ).toBe('accepted');
    expect(submit(session, 'turn', { kind: 'queue-waypoint', waypoint: bank }).status).toBe(
      'accepted',
    );
    session.advanceTicks(1);
    expect(group(session).moveWaypointRefs).toHaveLength(2);
    // Inject the same incapacitating condition that a resolved horse impact applies.
    internal(session).animals.injure(south.horseId, 1, south.horseStart);
    session.advanceTicks(1);
    expect(
      session.observe('reed').mounts?.some(({ riderEntityId }) => riderEntityId === south.riderId),
    ).toBe(false);
    expect(group(session)).toMatchObject({ activeOrder: { kind: 'hold' } });
    expect(group(session).moveWaypointRefs).toBeUndefined();
  } finally {
    session.dispose();
  }
});

it('rejects mounted waypoint editing for a mixed group and for multiple seated riders', () => {
  const scenario = createMountedPassageWaypointsScenario();
  const riders = scenario.groups.find(({ groupId }) => groupId === south.groupId)!;
  riders.memberIds.push(north.riderId);
  scenario.groups = scenario.groups.filter(({ groupId }) => groupId !== north.groupId);
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    for (const [index, rider] of [south, north].entries()) {
      expect(
        submit(session, `mount-${index}`, {
          kind: 'mount',
          riderEntityId: rider.riderId,
          horseEntityId: rider.horseId,
        }).status,
      ).toBe('accepted');
      session.advanceTicks(50);
      expect(
        session.observe('reed').mounts?.filter(({ phase }) => phase === 'mounted'),
      ).toHaveLength(index + 1);
      expect(
        submit(session, `rejected-${index}`, {
          kind: 'queue-waypoint',
          waypoint: south.destinationMeters,
        }),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    }
    exactReplay(session);
  } finally {
    session.dispose();
  }
});
