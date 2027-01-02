import { describe, expect, it } from 'vitest';

import type {
  EnemyContact,
  FactionObservation,
  GroundPointMeters,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import {
  createRaisedBridgeCompanyScenario,
  RAISED_BRIDGE_COMPANY_GROUP_ID,
  RAISED_BRIDGE_NORTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_DESTINATION,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import {
  createMountedPassageWaypointsScenario,
  MOUNTED_PASSAGE_RIDERS,
} from '../../packages/simulation/src/mountedPassageScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';
import {
  calculateRoutePreview,
  calculateWaypointRoutePreview,
} from '../../src/command/routePreview.js';

function observation(
  positions: readonly GroundPointMeters[],
  obstacles: FactionObservation['obstacles'] = [],
): FactionObservation {
  const memberIds = positions.map((_, index) => `blue-${index + 1}`);
  return {
    schemaVersion: 1,
    scenarioId: 'route-preview-test',
    factionId: 'blue',
    tick: 0,
    tickHz: 30,
    ownEntities: positions.map((position, index) => ({
      entityId: memberIds[index],
      factionId: 'blue',
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { ...position, y: 0 },
      facingRadians: 0,
    })),
    ownGroups: [
      {
        groupId: 'blue-group',
        revision: 1,
        memberIds,
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding', changedTick: 0, commandId: 'initial' },
      },
    ],
    enemyContacts: [],
    battleId: 'route-preview-battle',
    arenaBoundsMeters: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    obstacles,
  };
}

const wall = {
  obstacleId: 'wall',
  boundsMeters: { minX: -1, maxX: 1, minZ: -2, maxZ: 2 },
  heightMeters: 1,
};

describe('observation-safe route preview', () => {
  it('detours around a visible wreck and leaves a remembered vehicle position clear', () => {
    const snapshot = observation([{ x: -5, z: 0 }]);
    const destination = { x: 5, z: 0 };
    const baseline = calculateRoutePreview(snapshot, 'blue-group', destination);
    const wreck: VehicleContact = {
      vehicleId: 'draft-wreck',
      factionId: 'red',
      profileId: 'cart-v1',
      body: vehicleProfile('cart-v1').body,
      positionMeters: { x: 0, y: 0, z: 0 },
      facingRadians: 0,
      speedMetersPerSecond: 0,
      status: 'destroyed',
      observedTick: 0,
      visibility: 'visible',
    };
    const blocked = calculateRoutePreview(
      { ...snapshot, vehicleContacts: [wreck] },
      'blue-group',
      destination,
    );
    expect(blocked?.kind).toBe('formation');
    expect(blocked?.points.length).toBeGreaterThan(2);
    expect(
      calculateRoutePreview(
        { ...snapshot, vehicleContacts: [{ ...wreck, visibility: 'last-seen' }] },
        'blue-group',
        destination,
      ),
    ).toEqual(baseline);
  });

  it('ignores movement state, enemy contacts and unrelated friendly positions', () => {
    const visibleEnemy: EnemyContact = {
      entityId: 'red-1',
      observedTick: 0,
      visibility: 'visible',
      positionMeters: { x: 0, y: 0, z: 0 },
    };
    const baseline = observation([{ x: -5, z: 0 }], [wall]);
    const dynamicVariant = structuredClone(baseline);
    dynamicVariant.ownGroups[0].movement = {
      status: 'blocked',
      changedTick: 12,
      commandId: 'occupied-route',
      reason: 'occupied',
      phase: 'traversing',
    };
    dynamicVariant.enemyContacts = [visibleEnemy];
    dynamicVariant.ownEntities.push({
      entityId: 'blue-unrelated',
      factionId: 'blue',
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { x: 0, y: 0, z: 0 },
      facingRadians: 0,
    });
    dynamicVariant.ownGroups.push({
      groupId: 'blue-unrelated-group',
      revision: 1,
      memberIds: ['blue-unrelated'],
      activeOrder: { kind: 'move', destinationMeters: { x: 4, z: 4 } },
      movement: {
        status: 'moving',
        changedTick: 12,
        commandId: 'unrelated-move',
      },
    });

    expect(calculateRoutePreview(dynamicVariant, 'blue-group', { x: 5, z: 0 })).toEqual(
      calculateRoutePreview(baseline, 'blue-group', { x: 5, z: 0 }),
    );
  });

  it('detours a formation around a static wall', () => {
    const result = calculateRoutePreview(
      observation(
        [
          { x: -5, z: -0.5 },
          { x: -5, z: 0.5 },
        ],
        [wall],
      ),
      'blue-group',
      { x: 5, z: 0 },
    );

    expect(result?.kind).toBe('formation');
    expect(result?.points.length).toBeGreaterThan(2);
    expect(result?.points.at(-1)).toEqual({ x: 5, z: 0 });
  });

  it('labels a route through a gate that only a single disc can traverse', () => {
    const gate = [
      {
        obstacleId: 'west-wall',
        boundsMeters: { minX: -10, maxX: -0.95, minZ: -1, maxZ: 1 },
        heightMeters: 1,
      },
      {
        obstacleId: 'east-wall',
        boundsMeters: { minX: 0.95, maxX: 10, minZ: -1, maxZ: 1 },
        heightMeters: 1,
      },
    ];
    const result = calculateRoutePreview(
      observation(
        [
          { x: -2, z: 4 },
          { x: 0, z: 4 },
          { x: 2, z: 4 },
        ],
        gate,
      ),
      'blue-group',
      { x: 0, z: -4 },
    );

    expect(result?.kind).toBe('single-file');
    expect(result?.points.at(-1)).toEqual({ x: 0, z: -4 });
  });

  it('reports unreachable when static geometry blocks every route or the final footprint', () => {
    const sealedWall = {
      obstacleId: 'sealed-wall',
      boundsMeters: { minX: -10, maxX: 10, minZ: -1, maxZ: 1 },
      heightMeters: 1,
    };
    expect(
      calculateRoutePreview(observation([{ x: 0, z: 4 }], [sealedWall]), 'blue-group', {
        x: 0,
        z: -4,
      }),
    ).toEqual({ kind: 'unreachable', points: [], destination: { x: 0, z: -4 } });

    expect(
      calculateRoutePreview(
        observation([
          { x: -1, z: 0 },
          { x: 1, z: 0 },
        ]),
        'blue-group',
        { x: 9.5, z: 0 },
      )?.kind,
    ).toBe('unreachable');
  });
});

describe('ordered waypoint route preview', () => {
  it('connects each leg in order and totals the estimated terrain costs', () => {
    const start = { x: -5, z: 0 };
    const turn = { x: -5, z: 5 };
    const finish = { x: 5, z: 5 };
    const terrain = {
      cellsX: 1,
      cellsZ: 1,
      heightsMeters: [0, 0, 0, 0],
      cells: [{ surface: 'grass' as const }],
    };
    const snapshot = { ...observation([start]), terrain };
    const first = calculateRoutePreview(snapshot, 'blue-group', turn);
    const last = calculateRoutePreview({ ...observation([turn]), terrain }, 'blue-group', finish);
    expect(first?.terrainCostMeters).toBeGreaterThan(0);
    expect(last?.terrainCostMeters).toBeGreaterThan(0);
    expect(calculateWaypointRoutePreview(snapshot, 'blue-group', [turn, finish])).toEqual({
      kind: 'formation',
      destination: finish,
      points: [start, turn, finish],
      legs: [
        { kind: 'formation', points: [start, turn] },
        { kind: 'formation', points: [turn, finish] },
      ],
      stops: [turn, finish],
      terrainCostMeters: first!.terrainCostMeters! + last!.terrainCostMeters!,
    });
    expect(snapshot.ownEntities[0].positionMeters).toEqual({ ...start, y: 0 });
  });

  it('keeps only completed legs and identifies the first blocked stop', () => {
    const start = { x: -5, z: 0 };
    const approach = { x: -5, z: 5 };
    const blocked = { x: 0, z: 0 };
    const beyond = { x: 5, z: 5 };
    expect(
      calculateWaypointRoutePreview(observation([start], [wall]), 'blue-group', [
        approach,
        blocked,
        beyond,
      ]),
    ).toEqual({
      kind: 'unreachable',
      destination: blocked,
      points: [start, approach],
      legs: [{ kind: 'formation', points: [start, approach] }],
      stops: [approach, blocked, beyond],
      blockedWaypointIndex: 1,
    });
  });

  it('connects three open stops and marks a third stop whose formation overlaps a wall', () => {
    const snapshot = observation(
      [
        { x: -4.5, z: 7 },
        { x: -1.5, z: 7 },
      ],
      [wall],
    );
    const first = { x: -3, z: 5 };
    const second = { x: -3, z: 3 };
    const third = { x: -3, z: 0 };
    const open = calculateWaypointRoutePreview(snapshot, 'blue-group', [first, second, third]);

    expect(open).toMatchObject({
      kind: 'formation',
      destination: third,
      points: [{ x: -3, z: 7 }, first, second, third],
      legs: [
        { kind: 'formation', points: [{ x: -3, z: 7 }, first] },
        { kind: 'formation', points: [first, second] },
        { kind: 'formation', points: [second, third] },
      ],
    });
    expect(open?.blockedWaypointIndex).toBeUndefined();

    const narrow = { x: -2, z: 0 };
    expect(calculateRoutePreview(observation([second], [wall]), 'blue-group', narrow)?.kind).toBe(
      'formation',
    );
    expect(calculateWaypointRoutePreview(snapshot, 'blue-group', [first, second, narrow])).toEqual({
      kind: 'unreachable',
      destination: narrow,
      points: [{ x: -3, z: 7 }, first, second],
      legs: open?.legs?.slice(0, 2),
      stops: [first, second, narrow],
      blockedWaypointIndex: 2,
    });
  });

  it('reports a single-file leg in a longer march', () => {
    const snapshot = observation(
      [
        { x: -2, z: 4 },
        { x: 0, z: 4 },
        { x: 2, z: 4 },
      ],
      [
        {
          obstacleId: 'west-wall',
          boundsMeters: { minX: -10, maxX: -0.95, minZ: -1, maxZ: 1 },
          heightMeters: 1,
        },
        {
          obstacleId: 'east-wall',
          boundsMeters: { minX: 0.95, maxX: 10, minZ: -1, maxZ: 1 },
          heightMeters: 1,
        },
      ],
    );
    const throughGate = { x: 0, z: -4 };
    const finish = { x: 0, z: -7 };
    const preview = calculateWaypointRoutePreview(snapshot, 'blue-group', [throughGate, finish]);
    expect(preview?.kind).toBe('single-file');
    expect(preview?.legs?.map(({ kind }) => kind)).toEqual(['single-file', 'formation']);
    expect(preview?.points).toEqual([{ x: 0, z: 4 }, throughGate, finish]);
  });

  it('uses the planned facing for the following leg without moving the observed roster', () => {
    const snapshot = observation(
      [
        { x: -2, z: 6 },
        { x: 0, z: 6 },
        { x: 2, z: 6 },
      ],
      [
        {
          obstacleId: 'west',
          boundsMeters: { minX: -10, maxX: -1, minZ: -1, maxZ: 1 },
          heightMeters: 1,
        },
        {
          obstacleId: 'east',
          boundsMeters: { minX: 1, maxX: 10, minZ: -1, maxZ: 1 },
          heightMeters: 1,
        },
      ],
    );
    snapshot.ownGroups[0].moveFrameFacingRadians = 0;
    for (const member of snapshot.ownEntities) member.facingRadians = Math.PI / 2;
    const stop = { x: 0, z: 5, facingRadians: Math.PI / 2 };
    const finish = { x: 0, z: -5, facingRadians: 0 };
    const aimed = calculateWaypointRoutePreview(snapshot, 'blue-group', [stop, finish]);
    expect(aimed?.stops).toEqual([stop, finish]);
    expect(aimed?.legs?.map(({ kind }) => kind)).toEqual(['formation', 'formation']);
    const openFacing = calculateWaypointRoutePreview(snapshot, 'blue-group', [
      { x: stop.x, z: stop.z },
      finish,
    ]);
    expect(openFacing?.legs?.map(({ kind }) => kind)).toEqual(['formation', 'single-file']);
    expect(snapshot.ownEntities[0].positionMeters).toEqual({ x: -2, y: 0, z: 6 });
  });

  it('projects the mounted horse to the start of each subsequent supported leg', async () => {
    await initializeRapier();
    const battleId = 'mounted-waypoint-preview';
    const battle = new BattleSession(
      battleId,
      createMountedPassageWaypointsScenario(),
      createRapierSpatialQueries,
    );
    const { groupId, riderId, horseId } = MOUNTED_PASSAGE_RIDERS[0];
    try {
      expect(
        battle.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: 'mount-for-preview',
          issuerFactionId: 'reed',
          groupId,
          groupRevision: 1,
          order: { kind: 'mount', riderEntityId: riderId, horseEntityId: horseId },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(60);
      const snapshot = battle.observe('reed', false, true);
      const horse = snapshot.animalContacts?.find(({ entityId }) => entityId === horseId);
      expect(horse?.ownHorseCondition).toBeDefined();
      const first = { x: -1, z: 9 };
      const last = { x: -4, z: 9 };
      const route = calculateWaypointRoutePreview(snapshot, groupId, [first, last]);
      expect(route?.kind).toBe('formation');
      expect(route?.legs).toHaveLength(2);
      expect(route?.legs?.[0].points[0]).toMatchObject({
        x: horse?.positionMeters.x,
        z: horse?.positionMeters.z,
      });
      expect(route?.legs?.[1].points[0]).toEqual(first);
      expect(route?.destination).toEqual(last);
      expect(
        calculateWaypointRoutePreview(snapshot, groupId, [{ ...first, facingRadians: 0 }]),
      ).toBeNull();
    } finally {
      battle.dispose();
    }
  });

  it('limits legacy waypoint estimates to foot movement', () => {
    const snapshot = observation([{ x: -5, z: 0 }]);
    snapshot.mounts = [
      { riderEntityId: snapshot.ownEntities[0].entityId, horseEntityId: 'horse', phase: 'mounted' },
    ];
    expect(calculateWaypointRoutePreview(snapshot, 'blue-group', [{ x: 5, z: 0 }])).toBeNull();
  });
});

it('previews the returning ramp member while the other bridge warrior is still on the bank', () => {
  const battleId = 'mixed-support-bridge-preview';
  const battle = new BattleSession(battleId, createRaisedBridgeCompanyScenario());
  try {
    expect(
      battle.submit('reed', {
        schemaVersion: 1,
        battleId,
        commandId: 'take-bridge',
        issuerFactionId: 'reed',
        groupId: RAISED_BRIDGE_COMPANY_GROUP_ID,
        groupRevision: 1,
        order: {
          kind: 'move',
          destinationSurfaceId: 'ground',
          destinationMeters: RAISED_BRIDGE_NORTH_DESTINATION,
        },
      }).status,
    ).toBe('accepted');

    let snapshot = battle.observe('reed');
    while (battle.tick < 300) {
      battle.advanceTicks(1);
      snapshot = battle.observe('reed');
      if (
        snapshot.ownSurfaceAssignments?.some(({ supportId }) => supportId === 'ground') &&
        snapshot.ownSurfaceAssignments.some(
          ({ supportId }) => supportId === RAISED_BRIDGE_SOUTH_RAMP_ID,
        )
      )
        break;
    }

    const rampMember = snapshot.ownSurfaceAssignments?.find(
      ({ supportId }) => supportId === RAISED_BRIDGE_SOUTH_RAMP_ID,
    );
    expect(rampMember).toBeDefined();
    const entities = [...snapshot.ownEntities].sort(
      (left, right) =>
        Number(left.entityId === rampMember!.entityId) -
        Number(right.entityId === rampMember!.entityId),
    );
    const preview = calculateRoutePreview(
      { ...snapshot, ownEntities: entities },
      RAISED_BRIDGE_COMPANY_GROUP_ID,
      RAISED_BRIDGE_SOUTH_DESTINATION,
      'ground',
    );
    expect(preview?.kind).toBe('single-file');
    expect(preview?.points[0].supportId).toBe(RAISED_BRIDGE_SOUTH_RAMP_ID);
    expect(preview?.destination).toEqual({ x: -6, y: 0, z: -12, supportId: 'ground' });
  } finally {
    battle.dispose();
  }
});
