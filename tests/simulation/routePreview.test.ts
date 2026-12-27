import { describe, expect, it } from 'vitest';

import type {
  EnemyContact,
  FactionObservation,
  GroundPointMeters,
  VehicleContact,
} from '../../packages/contracts/src/index.js';
import { vehicleProfile } from '../../packages/simulation/src/vehicleProfiles.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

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
