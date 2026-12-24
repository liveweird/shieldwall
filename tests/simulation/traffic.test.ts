import { beforeAll, describe, expect, it } from 'vitest';

import type {
  Command,
  CommandOrder,
  FactionObservation,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { GROUP_SPEED_METERS_PER_SECOND } from '../../packages/simulation/src/movement.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession, CROWD_MOVEMENT_RULESET_ID } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';

const BATTLE_ID = 'traffic-test';
const TICK_HZ = 30;
const MAXIMUM_STEP_METERS = GROUP_SPEED_METERS_PER_SECOND / TICK_HZ;
const LINE_SPACING_METERS = 0.85;

interface TrafficFixtureOptions {
  readonly count?: number;
  readonly gateWidth?: number;
  readonly contactPolicy?: Scenario['contactPolicy'];
  readonly opposingFaction?: boolean;
  readonly obstacles?: Scenario['obstacles'];
  readonly sentryPosition?: { readonly x: number; readonly z: number };
}

function lineEntities(prefix: string, factionId: string, count: number, z: number) {
  return Array.from({ length: count }, (_, index) => ({
    entityId: `${prefix}-${index}`,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement' as const],
    positionMeters: {
      x: (index - (count - 1) / 2) * LINE_SPACING_METERS,
      y: 0,
      z,
    },
    facingRadians: z > 0 ? Math.PI : 0,
  }));
}

function gate(width: number): NonNullable<Scenario['obstacles']> {
  return [
    {
      obstacleId: 'west-wall',
      boundsMeters: { minX: -16, maxX: -width / 2, minZ: -1, maxZ: 1 },
      heightMeters: 1.1,
    },
    {
      obstacleId: 'east-wall',
      boundsMeters: { minX: width / 2, maxX: 16, minZ: -1, maxZ: 1 },
      heightMeters: 1.1,
    },
  ];
}

function trafficFixture(options: TrafficFixtureOptions = {}): Scenario {
  const count = options.count ?? 4;
  const bFaction = options.opposingFaction ? 'red' : 'blue';
  const aMemberIds = Array.from({ length: count }, (_, index) => `a-${index}`);
  const bMemberIds = Array.from({ length: count }, (_, index) => `b-${index}`);
  return {
    schemaVersion: 1,
    scenarioId: `traffic-${count}`,
    rulesetId: CROWD_MOVEMENT_RULESET_ID,
    seed: 8104,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -16, maxX: 16, minZ: -8, maxZ: 8 },
    factionIds: ['blue', 'red'],
    entities: [
      ...lineEntities('a', 'blue', count, 6),
      ...lineEntities('b', bFaction, count, -6),
      {
        entityId: 'red-sentry',
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: {
          x: options.sentryPosition?.x ?? 14,
          y: 0,
          z: options.sentryPosition?.z ?? 7,
        },
        facingRadians: Math.PI,
      },
    ],
    groups: [
      { groupId: 'a-line', factionId: 'blue', memberIds: aMemberIds },
      { groupId: 'b-line', factionId: bFaction, memberIds: bMemberIds },
      { groupId: 'sentry', factionId: 'red', memberIds: ['red-sentry'] },
    ],
    obstacles: options.obstacles ?? gate(options.gateWidth ?? 1.8),
    contactPolicy: options.contactPolicy ?? 'all-visible-sandbox',
  };
}

function group(observation: FactionObservation, groupId: string) {
  const found = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!found) throw new Error(`Missing observed group ${groupId}.`);
  return found;
}

function command(
  factionId: string,
  groupId: string,
  commandId: string,
  order: CommandOrder,
  groupRevision = 1,
): Command {
  return {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: factionId,
    groupId,
    groupRevision,
    commandId,
    order,
  };
}

function submitSwap(session: BattleSession, opposingFaction = false): void {
  session.submit(
    'blue',
    command('blue', 'a-line', 'a-swap', {
      kind: 'move',
      destinationMeters: { x: 0, z: -6 },
    }),
  );
  const bFaction = opposingFaction ? 'red' : 'blue';
  session.submit(
    bFaction,
    command(bFaction, 'b-line', 'b-swap', {
      kind: 'move',
      destinationMeters: { x: 0, z: 6 },
    }),
  );
}

function assertSafeTick(
  before: readonly Pick<FactionObservation['ownEntities'][number], 'entityId' | 'positionMeters'>[],
  after: readonly Pick<FactionObservation['ownEntities'][number], 'entityId' | 'positionMeters'>[],
  scenario: Scenario,
): void {
  const previous = new Map(before.map((entity) => [entity.entityId, entity.positionMeters]));
  for (let left = 0; left < after.length; left += 1) {
    const leftEntity = after[left];
    const leftFrom = previous.get(leftEntity.entityId)!;
    const leftSweep = { from: leftFrom, to: leftEntity.positionMeters };
    expect(
      Math.hypot(leftSweep.to.x - leftSweep.from.x, leftSweep.to.z - leftSweep.from.z),
    ).toBeLessThanOrEqual(MAXIMUM_STEP_METERS + 1e-8);
    expect(
      staticSweepIsClear(leftSweep, scenario.arenaBoundsMeters, scenario.obstacles ?? []),
    ).toBe(true);
    for (let right = left + 1; right < after.length; right += 1) {
      const rightEntity = after[right];
      expect(
        segmentsWithinDistance(
          leftSweep,
          { from: previous.get(rightEntity.entityId)!, to: rightEntity.positionMeters },
          CHARACTER_RADIUS_METERS * 2,
        ),
      ).toBe(false);
    }
  }
}

function runSwap(
  scenario: Scenario,
  maximumTicks = 1410,
  opposingFaction = false,
): { session: BattleSession; arrivalTick?: number } {
  const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
  submitSwap(session, opposingFaction);
  let beforeBlue = session.observe('blue').ownEntities;
  let beforeAll = opposingFaction
    ? [...session.observe('blue').ownEntities, ...session.observe('blue').enemyContacts]
    : undefined;
  let arrivalTick: number | undefined;
  for (let tick = 1; tick <= maximumTicks; tick += 1) {
    session.advanceTicks(1);
    const blue = session.observe('blue');
    assertSafeTick(beforeBlue, blue.ownEntities, scenario);
    beforeBlue = blue.ownEntities;
    if (beforeAll) {
      const afterAll = [...blue.ownEntities, ...blue.enemyContacts];
      assertSafeTick(beforeAll, afterAll, scenario);
      beforeAll = afterAll;
    }
    const aArrived = group(blue, 'a-line').movement?.status === 'arrived';
    const bObservation = opposingFaction ? session.observe('red') : blue;
    const bArrived = group(bObservation, 'b-line').movement?.status === 'arrived';
    if (aArrived && bArrived) {
      arrivalTick = tick;
      break;
    }
  }
  return { session, arrivalTick };
}

function expectPreferredSlots(session: BattleSession, count: number): void {
  const positions = new Map(
    session
      .observe('blue')
      .ownEntities.map((entity) => [entity.entityId, entity.positionMeters] as const),
  );
  for (let index = 0; index < count; index += 1) {
    const expectedX = (index - (count - 1) / 2) * LINE_SPACING_METERS;
    expect(positions.get(`a-${index}`)?.x).toBeCloseTo(expectedX, 12);
    expect(positions.get(`a-${index}`)?.y).toBe(0);
    expect(positions.get(`a-${index}`)?.z).toBeCloseTo(-6, 12);
    expect(positions.get(`b-${index}`)?.x).toBeCloseTo(expectedX, 12);
    expect(positions.get(`b-${index}`)?.y).toBe(0);
    expect(positions.get(`b-${index}`)?.z).toBeCloseTo(6, 12);
  }
}

describe('same-faction traffic through narrow openings', () => {
  beforeAll(async () => {
    await initializeRapier();
  });

  it('requires an explicit Rapier factory for the crowd ruleset', () => {
    expect(() => new BattleSession(BATTLE_ID, trafficFixture({ count: 1 }))).toThrow(
      /spatial factory/i,
    );
  });

  it.each([
    [1, 1.1],
    [2, 1.8],
    [4, 1.1],
    [4, 3],
    [8, 1.8],
  ] as const)(
    'swaps representative %i-warrior lines through a %f m opening by tick 1410',
    (count, gateWidth) => {
      const { session, arrivalTick } = runSwap(trafficFixture({ count, gateWidth }));
      try {
        expect(arrivalTick).toBeDefined();
        expect(arrivalTick).toBeLessThanOrEqual(1410);
        expectPreferredSlots(session, count);
      } finally {
        session.dispose();
      }
    },
    15_000,
  );

  it('gives the lexically first equidistant group priority while the other waits at staging', () => {
    const session = new BattleSession(BATTLE_ID, trafficFixture(), createRapierSpatialQueries);
    try {
      submitSwap(session);
      session.advanceTicks(1);
      expect(group(session.observe('blue'), 'a-line').movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('moving');

      for (let tick = 0; tick < 300; tick += 1) {
        session.advanceTicks(1);
        const b = group(session.observe('blue'), 'b-line');
        if (b.movement?.status === 'blocked') break;
      }
      const staged = session.observe('blue');
      expect(group(staged, 'b-line').movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(group(staged, 'b-line').movement?.status).not.toBe('arrived');
      expect(
        staged.ownEntities
          .filter(({ entityId }) => entityId.startsWith('b-'))
          .some(({ positionMeters }) => Math.abs(positionMeters.x) > 2),
      ).toBe(true);

      session.advanceTicks(1410 - session.tick);
      expect(group(session.observe('blue'), 'a-line').movement?.status).toBe('arrived');
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('arrived');
    } finally {
      session.dispose();
    }
  });

  it('cancels staging safely when the yielding group is held before clearing the approach', () => {
    const session = new BattleSession(BATTLE_ID, trafficFixture(), createRapierSpatialQueries);
    try {
      submitSwap(session);
      session.advanceTicks(20);
      const beforeHold = session
        .observe('blue')
        .ownEntities.filter(({ entityId }) => entityId.startsWith('b-'));
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('moving');

      session.submit('blue', command('blue', 'b-line', 'hold-during-stage', { kind: 'hold' }));
      session.advanceTicks(1);
      session.advanceTicks(600);
      expect(
        session.observe('blue').ownEntities.filter(({ entityId }) => entityId.startsWith('b-')),
      ).toEqual(beforeHold);
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('holding');
      expect(group(session.observe('blue'), 'a-line').movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
    } finally {
      session.dispose();
    }
  });

  it('resumes the staged group when the winning command is replaced', () => {
    const session = new BattleSession(
      BATTLE_ID,
      trafficFixture({ count: 2 }),
      createRapierSpatialQueries,
    );
    try {
      submitSwap(session);
      session.advanceTicks(20);
      expect(group(session.observe('blue'), 'a-line').movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('moving');

      session.submit(
        'blue',
        command('blue', 'a-line', 'a-divert', {
          kind: 'move',
          destinationMeters: { x: 8, z: 6 },
        }),
      );
      session.advanceTicks(900);

      const observation = session.observe('blue');
      expect(group(observation, 'a-line').movement).toMatchObject({
        status: 'arrived',
        commandId: 'a-divert',
      });
      expect(group(observation, 'b-line').movement).toMatchObject({
        status: 'arrived',
        commandId: 'b-swap',
      });
    } finally {
      session.dispose();
    }
  });

  it('releases a completed stage when regrouping invalidates the yielding group', () => {
    const session = new BattleSession(BATTLE_ID, trafficFixture(), createRapierSpatialQueries);
    try {
      submitSwap(session);
      for (let tick = 0; tick < 300; tick += 1) {
        session.advanceTicks(1);
        if (group(session.observe('blue'), 'b-line').movement?.status === 'blocked') break;
      }
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('blocked');

      session.submit(
        'blue',
        command('blue', 'b-line', 'split-after-stage', {
          kind: 'split',
          memberIds: ['b-0'],
          newGroupId: 'detachment-0-after-stage',
        }),
      );
      session.advanceTicks(1);
      expect(group(session.observe('blue'), 'b-line')).toMatchObject({
        revision: 2,
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding' },
      });
      expect(group(session.observe('blue'), 'detachment-0-after-stage')).toMatchObject({
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding' },
      });
      session.advanceTicks(600);
      expect(group(session.observe('blue'), 'a-line').movement?.status).toBe('arrived');
    } finally {
      session.dispose();
    }
  });

  it('holds a third friendly approach behind the reservation and releases it afterward', () => {
    const scenario = trafficFixture({ count: 2 });
    scenario.entities.push({
      entityId: 'c-0',
      factionId: 'blue',
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { x: 0, y: 0, z: 7.2 },
      facingRadians: Math.PI,
    });
    scenario.groups.push({ groupId: 'c-line', factionId: 'blue', memberIds: ['c-0'] });
    const session = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      submitSwap(session);
      session.submit(
        'blue',
        command('blue', 'c-line', 'c-follow', {
          kind: 'move',
          destinationMeters: { x: 0, z: -5 },
        }),
      );
      const start = session
        .observe('blue')
        .ownEntities.find(({ entityId }) => entityId === 'c-0')?.positionMeters;
      session.advanceTicks(1);
      expect(group(session.observe('blue'), 'c-line').movement).toMatchObject({
        status: 'blocked',
        reason: 'occupied',
      });

      for (let tick = 0; tick < 800; tick += 1) {
        session.advanceTicks(1);
        if (group(session.observe('blue'), 'a-line').movement?.status === 'arrived') break;
      }
      expect(group(session.observe('blue'), 'a-line').movement?.status).toBe('arrived');
      expect(
        session.observe('blue').ownEntities.find(({ entityId }) => entityId === 'c-0')
          ?.positionMeters,
      ).toEqual(start);

      for (let tick = 0; tick < 800; tick += 1) {
        session.advanceTicks(1);
        const observation = session.observe('blue');
        expect(
          observation.ownEntities.find(({ entityId }) => entityId === 'c-0')?.positionMeters,
        ).toEqual(start);
        if (group(observation, 'b-line').movement?.status === 'arrived') break;
      }
      expect(group(session.observe('blue'), 'b-line').movement?.status).toBe('arrived');

      for (let tick = 0; tick < 800; tick += 1) {
        session.advanceTicks(1);
        if (group(session.observe('blue'), 'c-line').movement?.status === 'arrived') break;
      }
      const released = session.observe('blue');
      expect(
        group(released, 'c-line').movement?.status,
        JSON.stringify({ groups: released.ownGroups, entities: released.ownEntities }),
      ).toBe('arrived');
      expect(
        released.ownEntities.find(({ entityId }) => entityId === 'c-0')?.positionMeters,
      ).toMatchObject({ x: expect.closeTo(0, 12), y: 0, z: expect.closeTo(-5, 12) });
    } finally {
      session.dispose();
    }
  });

  it.each([
    ['foreign faction', trafficFixture({ count: 2, opposingFaction: true }), true],
    [
      'impossible staging pocket',
      trafficFixture({
        count: 4,
        obstacles: [
          ...gate(1.8),
          {
            obstacleId: 'west-pocket-wall',
            boundsMeters: { minX: -16, maxX: -3, minZ: -8, maxZ: -1.5 },
            heightMeters: 1.1,
          },
          {
            obstacleId: 'east-pocket-wall',
            boundsMeters: { minX: 3, maxX: 16, minZ: -8, maxZ: -1.5 },
            heightMeters: 1.1,
          },
        ],
      }),
      false,
    ],
  ] as const)(
    'keeps %s physically blocked without unsafe motion',
    (_, scenario, opposingFaction) => {
      const { session, arrivalTick } = runSwap(scenario, 500, opposingFaction);
      try {
        expect(arrivalTick).toBeUndefined();
        const blue = session.observe('blue');
        expect(group(blue, 'a-line').movement).toMatchObject({
          status: 'blocked',
          reason: 'occupied',
        });
      } finally {
        session.dispose();
      }
    },
  );

  it('produces identical traffic with a hidden remote enemy on either side of the arena', () => {
    const east = runSwap(
      trafficFixture({
        count: 2,
        contactPolicy: 'hidden',
        sentryPosition: { x: 14, z: 7 },
      }),
    );
    const west = runSwap(
      trafficFixture({
        count: 2,
        contactPolicy: 'hidden',
        sentryPosition: { x: -14, z: 7 },
      }),
    );
    try {
      expect(east.session.observe('blue').enemyContacts).toEqual([]);
      expect(west.session.observe('blue').enemyContacts).toEqual([]);
      expect(east.arrivalTick).toBeDefined();
      expect(west.arrivalTick).toBe(east.arrivalTick);
      expect(west.session.observe('blue')).toEqual(east.session.observe('blue'));
      expectPreferredSlots(east.session, 2);
      expectPreferredSlots(west.session, 2);
    } finally {
      east.session.dispose();
      west.session.dispose();
    }
  });

  it('passes head-on in open ground without a gate reservation', () => {
    const scenario = trafficFixture({ count: 1, obstacles: [] });
    const { session, arrivalTick } = runSwap(scenario, 600);
    try {
      expect(arrivalTick).toBeDefined();
      expect(arrivalTick).toBeLessThanOrEqual(600);
      expectPreferredSlots(session, 1);
    } finally {
      session.dispose();
    }
  });

  it('replays identically and reaches the same state at equal scheduled ticks', () => {
    const scenario = trafficFixture({ count: 2 });
    const direct = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
    try {
      submitSwap(direct);
      direct.advanceTicks(420);
      const trace = direct.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }

      for (const rate of [1, 2, 4] as const) {
        const scheduled = new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
        try {
          const clock = new FixedTickScheduler(0, rate);
          submitSwap(scheduled);
          let wallMs = 0;
          while (scheduled.tick < 420) {
            wallMs += 5;
            scheduled.advanceTicks(clock.pulse(wallMs).steps);
          }
          expect(scheduled.exportTrace()).toEqual(trace);
          expect(scheduled.observe('blue')).toEqual(direct.observe('blue'));
        } finally {
          scheduled.dispose();
        }
      }
    } finally {
      direct.dispose();
    }
  });
});
