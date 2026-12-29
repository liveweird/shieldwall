import { describe, expect, it } from 'vitest';

import {
  parseFactionObservation,
  type Command,
  type CommandOrder,
  type FormationSpec,
  type GroundPointMeters,
  type LivingEntity,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { createChokepointScenario } from '../../packages/simulation/src/demoScenario.js';
import { formationForRoster } from '../../packages/simulation/src/formation.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  ADAPTIVE_MOVEMENT_RULESET_ID,
  DYNAMIC_GROUPS_RULESET_ID,
  FORMATION_ORDERS_RULESET_ID,
  LEGACY_RULESET_ID,
  MOVEMENT_RULESET_ID,
  BattleSession,
} from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';

const BATTLE_ID = 'formation-orders-battle';
const TOLERANCE = 1e-8;

function lineEntities(count: number, spacing = 1): LivingEntity[] {
  return Array.from({ length: count }, (_, index) => ({
    entityId: `blue-${index}`,
    factionId: 'blue',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: (index - (count - 1) / 2) * spacing, y: 0, z: 0 },
    facingRadians: 0,
  }));
}

function fixture(
  blueEntities: LivingEntity[] = lineEntities(8),
  rulesetId = FORMATION_ORDERS_RULESET_ID,
): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'formation-orders-fixture',
    rulesetId,
    seed: 61,
    tickHz: 30,
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    factionIds: ['blue', 'red'],
    entities: [
      ...blueEntities,
      {
        entityId: 'red-0',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: 20, y: 0, z: 20 },
        facingRadians: Math.PI,
      },
    ],
    groups: [
      {
        groupId: 'line',
        factionId: 'blue',
        memberIds: blueEntities.map(({ entityId }) => entityId),
      },
      { groupId: 'sentry', factionId: 'red', memberIds: ['red-0'] },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

function command(
  commandId: string,
  order: CommandOrder,
  groupId = 'line',
  groupRevision = 1,
  issuerFactionId = 'blue',
): Command {
  return {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId,
    groupId,
    groupRevision,
    order,
  };
}

function form(filesPerRank: number, facingRadians: number): CommandOrder {
  return { kind: 'form', formation: { filesPerRank, facingRadians } };
}

function observedGroup(session: BattleSession, groupId = 'line', factionId = 'blue') {
  const found = session
    .observe(factionId)
    .ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!found) throw new Error(`Missing observed group ${groupId}.`);
  return found;
}

function groupGroundPositions(
  session: BattleSession,
  factionId: string,
  groupId: string,
): GroundPointMeters[] {
  const observation = session.observe(factionId);
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!group) throw new Error(`Missing observed group ${groupId}.`);
  const entities = new Map(
    observation.ownEntities.map((entity) => [entity.entityId, entity.positionMeters] as const),
  );
  return group.memberIds.map((memberId) => {
    const position = entities.get(memberId);
    if (!position) throw new Error(`Missing observed member ${memberId}.`);
    return { x: position.x, z: position.z };
  });
}

function groundPositions(session: BattleSession, factionId = 'blue'): GroundPointMeters[] {
  return session.observe(factionId).ownEntities.map(({ positionMeters: { x, z } }) => ({ x, z }));
}

function centroid(points: readonly GroundPointMeters[]): GroundPointMeters {
  return points.reduce(
    (sum, point) => ({ x: sum.x + point.x / points.length, z: sum.z + point.z / points.length }),
    { x: 0, z: 0 },
  );
}

function formationSlots(
  count: number,
  filesPerRank: number,
  facingRadians: number,
  center: GroundPointMeters,
  rankWidths = Array.from({ length: Math.ceil(count / filesPerRank) }, (_, rank) =>
    Math.min(filesPerRank, count - rank * filesPerRank),
  ),
): GroundPointMeters[] {
  const local: GroundPointMeters[] = [];
  for (const [rank, rankSize] of rankWidths.entries()) {
    for (let file = 0; file < rankSize; file += 1) {
      local.push({ x: file - (rankSize - 1) / 2, z: -rank });
    }
  }
  const localCenter = centroid(local);
  const cosine = Math.cos(facingRadians);
  const sine = Math.sin(facingRadians);
  return local.map((point) => {
    const right = point.x - localCenter.x;
    const forward = point.z - localCenter.z;
    return {
      x: center.x + right * cosine + forward * sine,
      z: center.z - right * sine + forward * cosine,
    };
  });
}

function expectPoint(actual: GroundPointMeters, expected: GroundPointMeters): void {
  expect(actual.x).toBeCloseTo(expected.x, 8);
  expect(actual.z).toBeCloseTo(expected.z, 8);
}

function expectSamePointSet(
  actual: readonly GroundPointMeters[],
  expected: readonly GroundPointMeters[],
): void {
  expect(actual).toHaveLength(expected.length);
  const unmatched = [...expected];
  for (const point of actual) {
    let nearestIndex = -1;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < unmatched.length; index += 1) {
      const distance = Math.hypot(point.x - unmatched[index].x, point.z - unmatched[index].z);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    expect(nearestDistance).toBeLessThanOrEqual(TOLERANCE);
    expectPoint(point, unmatched.splice(nearestIndex, 1)[0]);
  }
  expect(unmatched).toEqual([]);
}

function assertSafeFrame(
  before: readonly GroundPointMeters[],
  after: readonly GroundPointMeters[],
  scenario: Scenario,
): number[] {
  const distances = after.map((point, index) =>
    Math.hypot(point.x - before[index].x, point.z - before[index].z),
  );
  for (let left = 0; left < after.length; left += 1) {
    expect(distances[left]).toBeLessThanOrEqual(GROUP_SPEED_METERS_PER_SECOND / 30 + TOLERANCE);
    expect(
      staticSweepIsClear(
        { from: before[left], to: after[left] },
        scenario.arenaBoundsMeters,
        scenario.obstacles ?? [],
      ),
    ).toBe(true);
    for (let right = left + 1; right < after.length; right += 1) {
      expect(
        segmentsWithinDistance(
          { from: before[left], to: after[left] },
          { from: before[right], to: after[right] },
          CHARACTER_RADIUS_METERS * 2,
        ),
      ).toBe(false);
    }
  }
  return distances;
}

function advanceUntilSettled(
  session: BattleSession,
  maximumTicks = 3_000,
  factionId = 'blue',
  groupId = 'line',
): number {
  for (let elapsed = 1; elapsed <= maximumTicks; elapsed += 1) {
    session.advanceTicks(1);
    const movement = observedGroup(session, groupId, factionId).movement;
    if (movement?.status === 'arrived' || movement?.status === 'blocked') return elapsed;
  }
  throw new Error(`Formation did not settle within ${maximumTicks} ticks.`);
}

function assignmentCost(
  starts: readonly GroundPointMeters[],
  assigned: readonly GroundPointMeters[],
): number {
  return starts.reduce((total, start, index) => {
    const dx = start.x - assigned[index].x;
    const dz = start.z - assigned[index].z;
    return total + dx * dx + dz * dz;
  }, 0);
}

function minimumAssignmentCost(
  starts: readonly GroundPointMeters[],
  slots: readonly GroundPointMeters[],
): number {
  const best = new Map<number, number>();
  const visit = (memberIndex: number, used: number): number => {
    if (memberIndex === starts.length) return 0;
    const key = memberIndex * 2 ** slots.length + used;
    const cached = best.get(key);
    if (cached !== undefined) return cached;
    let result = Number.POSITIVE_INFINITY;
    for (let slot = 0; slot < slots.length; slot += 1) {
      if ((used & (1 << slot)) !== 0) continue;
      const dx = starts[memberIndex].x - slots[slot].x;
      const dz = starts[memberIndex].z - slots[slot].z;
      result = Math.min(result, dx * dx + dz * dz + visit(memberIndex + 1, used | (1 << slot)));
    }
    best.set(key, result);
    return result;
  };
  return visit(0, 0);
}

describe('formation orders through BattleSession', () => {
  it('forms an eight-warrior column then a quarter-turned line with synchronized safe steps', () => {
    const scenario = fixture();
    const session = new BattleSession(BATTLE_ID, scenario);
    const originalCenter = centroid(groundPositions(session));

    expect(session.submit('blue', command('column', form(1, 0)))).toMatchObject({
      status: 'accepted',
      executeTick: 1,
    });
    let before = groundPositions(session);
    let sawMoving = false;
    let elapsed = 0;
    for (; elapsed < 1_000; elapsed += 1) {
      session.advanceTicks(1);
      const after = groundPositions(session);
      const distances = assertSafeFrame(before, after, scenario);
      const movement = observedGroup(session).movement;
      if (movement?.status === 'moving') {
        sawMoving = true;
        expect(movement.phase).toBe('reforming');
        expect(distances.every((distance) => distance > 0)).toBe(true);
      }
      before = after;
      if (movement?.status === 'arrived') break;
    }
    expect(elapsed).toBeLessThan(1_000);
    expect(sawMoving).toBe(true);
    expect(observedGroup(session)).toMatchObject({
      activeOrder: form(1, 0),
      formation: { filesPerRank: 1, facingRadians: 0 },
      movement: { status: 'arrived', commandId: 'column' },
    });
    expectSamePointSet(groundPositions(session), formationSlots(8, 1, 0, originalCenter));

    expect(session.submit('blue', command('quarter-line', form(8, Math.PI / 2)))).toMatchObject({
      status: 'accepted',
    });
    advanceUntilSettled(session);
    const final = session.observe('blue');
    expectSamePointSet(
      final.ownEntities.map(({ positionMeters }) => positionMeters),
      formationSlots(8, 8, Math.PI / 2, originalCenter),
    );
    expect(final.ownEntities.every(({ facingRadians }) => facingRadians === Math.PI / 2)).toBe(
      true,
    );
    expect(parseFactionObservation(final)).toEqual(final);
  });

  it('centers a custom partial rank, chooses a stable minimum-cost assignment, and faces a singleton', () => {
    const blue = lineEntities(5, 1.4);
    blue[0].positionMeters.z = -1.5;
    blue[4].positionMeters.z = 0.75;
    const scenario = fixture(blue);
    const starts = blue.map(({ positionMeters: { x, z } }) => ({ x, z }));
    const center = centroid(starts);
    const formation = { filesPerRank: 3, facingRadians: Math.PI / 6 };
    const expectedSlots = formationSlots(
      5,
      formation.filesPerRank,
      formation.facingRadians,
      center,
    );
    const first = new BattleSession(BATTLE_ID, scenario);
    const second = new BattleSession(BATTLE_ID, scenario);

    for (const session of [first, second]) {
      session.submit('blue', command('partial', { kind: 'form', formation }));
      advanceUntilSettled(session);
      expect(observedGroup(session).movement?.status).toBe('arrived');
      expectSamePointSet(groundPositions(session), expectedSlots);
    }
    const assigned = groundPositions(first);
    expect(assignmentCost(starts, assigned)).toBeCloseTo(
      minimumAssignmentCost(starts, expectedSlots),
      8,
    );
    expect(groundPositions(second)).toEqual(assigned);

    const singletonScenario = fixture(lineEntities(1));
    const singleton = new BattleSession(BATTLE_ID, singletonScenario);
    singleton.submit('blue', command('singleton-facing', form(1, 1.25)));
    singleton.advanceTicks(1);
    expect(singleton.observe('blue').ownEntities[0]).toMatchObject({
      positionMeters: singletonScenario.entities[0].positionMeters,
      facingRadians: 1.25,
    });
    expect(observedGroup(singleton)).toMatchObject({
      formation: { filesPerRank: 1, facingRadians: 1.25 },
      movement: { status: 'arrived' },
    });
  });

  it('reports a statically impossible form without teleporting or replacing the prior preference', () => {
    const scenario = fixture();
    scenario.obstacles = [
      {
        obstacleId: 'column-blocker',
        boundsMeters: { minX: -0.1, maxX: 0.1, minZ: 2.4, maxZ: 2.6 },
        heightMeters: 1,
      },
    ];
    const session = new BattleSession(BATTLE_ID, scenario);
    session.submit('blue', command('prefer-line', form(8, 0)));
    session.advanceTicks(1);
    expect(observedGroup(session).formation).toEqual({ filesPerRank: 8, facingRadians: 0 });
    const beforeBlockedOrder = session.observe('blue').ownEntities;

    session.submit('blue', command('blocked-column', form(1, 0)));
    session.advanceTicks(1);
    expect(observedGroup(session)).toMatchObject({
      activeOrder: form(1, 0),
      formation: { filesPerRank: 8, facingRadians: 0 },
      movement: { status: 'blocked', reason: 'no-route', commandId: 'blocked-column' },
    });
    expect(session.observe('blue').ownEntities).toEqual(beforeBlockedOrder);
    session.advanceTicks(30);
    expect(session.observe('blue').ownEntities).toEqual(beforeBlockedOrder);
  });

  it('blocks atomically on an occupying warrior and retries after the occupant clears', () => {
    const scenario = fixture(lineEntities(2, 2));
    scenario.entities.at(-1)!.positionMeters = { x: 0, y: 0, z: 0.5 };
    const session = new BattleSession(BATTLE_ID, scenario);
    session.submit('blue', command('occupied-column', form(1, 0)));

    let blockedPositions: GroundPointMeters[] | undefined;
    let before = groundPositions(session);
    for (let tick = 0; tick < 200; tick += 1) {
      session.advanceTicks(1);
      const after = groundPositions(session);
      const distances = assertSafeFrame(before, after, scenario);
      expect(
        distances.every((distance) => distance === 0) ||
          distances.every((distance) => distance > 0),
      ).toBe(true);
      before = after;
      if (observedGroup(session).movement?.reason === 'occupied') {
        blockedPositions = after;
        break;
      }
    }
    expect(blockedPositions).toBeDefined();
    expect(observedGroup(session).movement).toMatchObject({
      status: 'blocked',
      reason: 'occupied',
      phase: 'reforming',
    });
    session.advanceTicks(10);
    expect(groundPositions(session)).toEqual(blockedPositions);

    session.submit(
      'red',
      command(
        'clear-occupant',
        { kind: 'move', destinationMeters: { x: 0, z: 5 } },
        'sentry',
        1,
        'red',
      ),
    );
    for (let tick = 0; tick < 1_000; tick += 1) {
      session.advanceTicks(1);
      if (observedGroup(session).movement?.status === 'arrived') break;
    }
    expect(observedGroup(session).movement?.status).toBe('arrived');
    expectSamePointSet(groundPositions(session), formationSlots(2, 1, 0, { x: 0, z: 0 }));
  });

  it('holds an interrupted form in place and applies its planned preference to a replacement move', () => {
    const scenario = fixture();
    const session = new BattleSession(BATTLE_ID, scenario);
    const preferred = { filesPerRank: 2, facingRadians: 0.4 };
    session.submit('blue', command('start-form', { kind: 'form', formation: preferred }));
    session.advanceTicks(8);
    const interrupted = session.observe('blue').ownEntities;
    expect(observedGroup(session)).toMatchObject({
      formation: preferred,
      movement: { status: 'moving', phase: 'reforming' },
    });

    session.submit('blue', command('hold-form', { kind: 'hold' }));
    session.advanceTicks(20);
    expect(session.observe('blue').ownEntities).toEqual(interrupted);
    expect(observedGroup(session)).toMatchObject({
      activeOrder: { kind: 'hold' },
      formation: preferred,
      movement: { status: 'holding', commandId: 'hold-form' },
    });

    const destination = { x: 7, z: -5 };
    session.submit(
      'blue',
      command('replacement-move', { kind: 'move', destinationMeters: destination }),
    );
    advanceUntilSettled(session);
    const final = session.observe('blue');
    expect(observedGroup(session)).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: destination },
      formation: preferred,
      movement: { status: 'arrived', commandId: 'replacement-move' },
    });
    expectSamePointSet(
      final.ownEntities.map(({ positionMeters }) => positionMeters),
      formationSlots(8, preferred.filesPerRank, preferred.facingRadians, destination),
    );
    expect(
      final.ownEntities.every(({ facingRadians }) => facingRadians === preferred.facingRadians),
    ).toBe(true);
  });

  it('regroups during formation from actual positions and clears explicit preferences', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    session.submit('blue', command('forming', form(1, 0)));
    session.advanceTicks(6);
    expect(observedGroup(session).movement?.status).toBe('moving');
    const beforeSplit = session.observe('blue').ownEntities;

    session.submit(
      'blue',
      command('split-forming', {
        kind: 'split',
        memberIds: ['blue-1', 'blue-6'],
        newGroupId: 'detachment-0-formed',
      }),
    );
    session.advanceTicks(1);
    expect(session.observe('blue').ownEntities).toEqual(beforeSplit);
    expect(observedGroup(session)).toMatchObject({
      revision: 2,
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding', commandId: 'split-forming' },
    });
    expect(observedGroup(session).formation).toBeUndefined();
    expect(observedGroup(session, 'detachment-0-formed')).toMatchObject({
      revision: 1,
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding', commandId: 'split-forming' },
    });
    expect(observedGroup(session, 'detachment-0-formed').formation).toBeUndefined();
  });

  it('rejects oversized formations and form orders under every earlier ruleset', () => {
    const current = new BattleSession(BATTLE_ID, fixture());
    const before = current.observe('blue');
    expect(current.submit('blue', command('too-many-files', form(9, 0)))).toMatchObject({
      status: 'rejected',
      reason: 'invalid-formation',
    });
    expect(current.observe('blue')).toEqual(before);

    for (const rulesetId of [
      LEGACY_RULESET_ID,
      MOVEMENT_RULESET_ID,
      ADAPTIVE_MOVEMENT_RULESET_ID,
      DYNAMIC_GROUPS_RULESET_ID,
    ]) {
      const session = new BattleSession(BATTLE_ID, fixture(lineEntities(8), rulesetId));
      expect(session.submit('blue', command(`unsupported-${rulesetId}`, form(1, 0)))).toMatchObject(
        {
          status: 'rejected',
          reason: 'unsupported-order',
        },
      );
    }
  });

  it.each([
    { count: 8, rankWidths: [2, 2, 2, 1, 1], formation: { filesPerRank: 2, rankCount: 5 } },
    {
      count: 9,
      rankWidths: [2, 3, 4],
      formation: { filesPerRank: 4, rankCount: 3, shape: 'wedge' as const },
    },
  ])(
    'forms and moves $rankWidths ranks with centered, swept slots',
    ({ count, rankWidths, formation }) => {
      const scenario = fixture(lineEntities(count));
      const session = new BattleSession(BATTLE_ID, scenario);
      const requested = { ...formation, facingRadians: 0.4 };
      const origin = centroid(groundPositions(session));
      const order: CommandOrder = { kind: 'form', formation: requested };
      expect(session.submit('blue', command('ranks', order)).status).toBe('accepted');
      let before = groundPositions(session);
      for (let tick = 0; tick < 1_000; tick += 1) {
        session.advanceTicks(1);
        const after = groundPositions(session);
        assertSafeFrame(before, after, scenario);
        before = after;
        if (observedGroup(session).movement?.status !== 'moving') break;
      }
      expect(observedGroup(session).movement?.status).toBe('arrived');
      expectSamePointSet(
        groundPositions(session),
        formationSlots(count, requested.filesPerRank, requested.facingRadians, origin, rankWidths),
      );

      const destinationMeters = { x: 8, z: 5 };
      expect(
        session.submit('blue', command('advance-ranks', { kind: 'move', destinationMeters }))
          .status,
      ).toBe('accepted');
      advanceUntilSettled(session);
      expect(observedGroup(session)).toMatchObject({
        formation: requested,
        movement: { status: 'arrived', commandId: 'advance-ranks' },
      });
      expectSamePointSet(
        groundPositions(session),
        formationSlots(
          count,
          requested.filesPerRank,
          requested.facingRadians,
          destinationMeters,
          rankWidths,
        ),
      );
      expect(parseFactionObservation(session.observe('blue'))).toEqual(session.observe('blue'));
      expect(replayTrace(session.exportTrace()).exportTrace()).toEqual(session.exportTrace());
    },
  );

  it('rejects invalid rank and wedge combinations without changing the order', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    const before = session.observe('blue');
    const invalid: Omit<FormationSpec, 'facingRadians'>[] = [
      { filesPerRank: 2, rankCount: 9 },
      { filesPerRank: 3, rankCount: 5 },
      { filesPerRank: 4, shape: 'wedge' },
      { filesPerRank: 8, rankCount: 1, shape: 'wedge' },
      { filesPerRank: 1, rankCount: 8, shape: 'wedge' },
      { filesPerRank: 4, rankCount: 3, shape: 'wedge', stance: 'shieldwall' },
    ];
    for (const [index, formation] of invalid.entries()) {
      expect(
        session.submit(
          'blue',
          command(`invalid-ranks-${index}`, {
            kind: 'form',
            formation: { ...formation, facingRadians: 0 },
          }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'invalid-formation' });
    }
    expect(session.observe('blue')).toEqual(before);
  });

  it('normalizes exact ranks and wedges when active members are lost', () => {
    expect(formationForRoster({ filesPerRank: 2, rankCount: 5, facingRadians: 0 }, 3)).toEqual({
      filesPerRank: 1,
      rankCount: 3,
      facingRadians: 0,
    });
    const wedge = { filesPerRank: 4, rankCount: 3, facingRadians: 0, shape: 'wedge' } as const;
    expect(formationForRoster(wedge, 3)).toEqual({
      filesPerRank: 2,
      rankCount: 2,
      facingRadians: 0,
      shape: 'wedge',
    });
    expect(formationForRoster(wedge, 2)).toEqual({
      filesPerRank: 2,
      rankCount: 1,
      facingRadians: 0,
    });
  });

  it('forms one hundred warriors deterministically in an open arena', () => {
    const blue = Array.from({ length: 100 }, (_, index) => ({
      entityId: `blue-${index}`,
      factionId: 'blue',
      speciesId: 'human',
      capabilities: ['group-movement' as const],
      positionMeters: {
        x: (index % 10) * 1.2 - 5.4,
        y: 0,
        z: Math.floor(index / 10) * 1.2 - 5.4,
      },
      facingRadians: 0,
    }));
    const scenario = fixture(blue);
    const session = new BattleSession(BATTLE_ID, scenario);
    const requested = { filesPerRank: 7, facingRadians: 0.37 };
    session.submit('blue', command('form-hundred', { kind: 'form', formation: requested }));
    advanceUntilSettled(session, 5_000);

    const observation = session.observe('blue');
    expect(observedGroup(session)).toMatchObject({
      formation: requested,
      movement: { status: 'arrived', commandId: 'form-hundred' },
    });
    expectSamePointSet(
      observation.ownEntities.map(({ positionMeters }) => positionMeters),
      formationSlots(100, requested.filesPerRank, requested.facingRadians, { x: 0, z: 0 }),
    );
    expect(observation.ownEntities.every(({ facingRadians }) => facingRadians === 0.37)).toBe(true);
  });

  it('carries an explicit column preference through the chokepoint before reforming a line', () => {
    const scenario = {
      ...createChokepointScenario(),
      rulesetId: FORMATION_ORDERS_RULESET_ID,
    };
    const session = new BattleSession(BATTLE_ID, scenario);
    const column = { filesPerRank: 1, facingRadians: Math.PI };
    const destination = { x: -7, z: -9 };

    session.submit(
      'reed',
      command('gate-column', { kind: 'form', formation: column }, 'reed-line', 1, 'reed'),
    );
    advanceUntilSettled(session, 3_000, 'reed', 'reed-line');
    expect(observedGroup(session, 'reed-line', 'reed')).toMatchObject({
      formation: column,
      movement: { status: 'arrived', commandId: 'gate-column' },
    });
    expectSamePointSet(
      groupGroundPositions(session, 'reed', 'reed-line'),
      formationSlots(8, 1, Math.PI, { x: -7, z: 8 }),
    );

    session.submit(
      'reed',
      command(
        'through-gate',
        { kind: 'move', destinationMeters: destination },
        'reed-line',
        1,
        'reed',
      ),
    );
    advanceUntilSettled(session, 3_000, 'reed', 'reed-line');
    const afterPassage = session.observe('reed');
    expect(observedGroup(session, 'reed-line', 'reed')).toMatchObject({
      activeOrder: { kind: 'move', destinationMeters: destination },
      formation: column,
      movement: { status: 'arrived', commandId: 'through-gate' },
    });
    expectSamePointSet(
      groupGroundPositions(session, 'reed', 'reed-line'),
      formationSlots(8, 1, Math.PI, destination),
    );
    const reedLineIds = new Set(observedGroup(session, 'reed-line', 'reed').memberIds);
    expect(
      afterPassage.ownEntities
        .filter(({ entityId }) => reedLineIds.has(entityId))
        .every(({ facingRadians }) => facingRadians === Math.PI),
    ).toBe(true);

    const line = { filesPerRank: 8, facingRadians: Math.PI };
    session.submit(
      'reed',
      command('far-side-line', { kind: 'form', formation: line }, 'reed-line', 1, 'reed'),
    );
    advanceUntilSettled(session, 3_000, 'reed', 'reed-line');
    expect(observedGroup(session, 'reed-line', 'reed')).toMatchObject({
      formation: line,
      movement: { status: 'arrived', commandId: 'far-side-line' },
    });
    expectSamePointSet(
      groupGroundPositions(session, 'reed', 'reed-line'),
      formationSlots(8, 8, Math.PI, destination),
    );
    expect(
      session
        .observe('reed')
        .ownEntities.filter(({ entityId }) => reedLineIds.has(entityId))
        .every(({ facingRadians }) => facingRadians === Math.PI),
    ).toBe(true);
  });

  it('replays formation orders and produces identical traces at equal ticks for every battle rate', () => {
    const scenario = fixture();
    const direct = new BattleSession(BATTLE_ID, scenario);
    direct.submit('blue', command('scheduled-form', form(2, Math.PI / 3)));
    direct.advanceTicks(180);
    expect(replayTrace(direct.exportTrace()).exportTrace()).toEqual(direct.exportTrace());
    expect(replayTrace(direct.exportTrace()).observe('blue')).toEqual(direct.observe('blue'));

    for (const rate of [1, 2, 4] as const) {
      const scheduled = new BattleSession(BATTLE_ID, scenario);
      const clock = new FixedTickScheduler(0, rate);
      scheduled.submit('blue', command('scheduled-form', form(2, Math.PI / 3)));
      let wallMs = 0;
      while (scheduled.tick < 180) {
        wallMs += 5;
        scheduled.advanceTicks(clock.pulse(wallMs).steps);
      }
      expect(scheduled.tick).toBe(180);
      expect(scheduled.exportTrace()).toEqual(direct.exportTrace());
    }
  });
});
