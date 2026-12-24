import { describe, expect, it } from 'vitest';

import type {
  LivingEntity,
  MeleeEvent,
  ObservedProjectile,
  RangedEvent,
} from '../../packages/contracts/src/index.js';
import { ObservationProjection } from '../../packages/simulation/src/observationProjection.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
} from '../../packages/simulation/src/perception.js';

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians = 0,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    condition: { stamina: 1, wounds: [], incapacitated: false },
  };
}

function arrow(projectileId: string, z: number, releasedTick = 2): ObservedProjectile {
  return {
    projectileId,
    arrowProfileId: 'norse-war-arrow',
    releasedTick,
    positionMeters: { x: 0, y: 1.5, z },
    velocityMetersPerSecond: { x: 0, y: 0, z: 20 },
  };
}

describe('S17 observation event projection', () => {
  it('publishes melee only when participants and contact point are visible, with a bounded ring', () => {
    const blue = warrior('blue', 'blue', 0, 0);
    const red = warrior('red', 'red', 0, 5);
    const hidden = warrior('hidden', 'red', 0, -5);
    const entities = [blue, red, hidden];
    const frame = createVisualFrame(10, entities, createObstacleVisibilityGeometry([]));
    const projection = new ObservationProjection();
    const visible: MeleeEvent = {
      tick: 10,
      attackerId: 'blue',
      targetId: 'red',
      result: 'hit',
      region: 'torso',
      contactPositionMeters: { x: 0, y: 1, z: 5 },
    };
    const hiddenParticipant: MeleeEvent = {
      tick: 10,
      attackerId: 'blue',
      targetId: 'hidden',
      result: 'miss',
    };
    const hiddenPoint = { ...visible, contactPositionMeters: { x: 0, y: 1, z: -5 } };

    projection.capture(10, frame, entities, [visible, hiddenParticipant, hiddenPoint], []);
    expect(projection.observeMelee('blue')).toEqual([visible]);

    for (let tick = 11; tick < 80; tick += 1) {
      projection.capture(
        tick,
        createVisualFrame(tick, entities, createObstacleVisibilityGeometry([])),
        entities,
        [{ ...visible, tick }],
        [],
      );
    }
    const retained = projection.observeMelee('blue');
    expect(retained).toHaveLength(64);
    expect(retained[0].tick).toBe(16);
  });

  it('does not allocate aliases or displace history for hidden ranged-event floods', () => {
    const blue = warrior('blue', 'blue', 0, 0);
    const red = warrior('red', 'red', 0, 5);
    const entities = [blue, red];
    const frame = createVisualFrame(20, entities, createObstacleVisibilityGeometry([]));
    const projection = new ObservationProjection();
    const release: RangedEvent = {
      kind: 'release',
      eventId: 'global-release',
      projectileId: 'global-arrow',
      tick: 20,
      positionMeters: { x: 0, y: 1.5, z: 1 },
      shooterId: 'blue',
    };
    projection.capture(20, frame, entities, [], [release]);
    const published = projection.observeRanged('blue')[0];
    expect(published.eventId).not.toBe(release.eventId);
    expect(published.projectileId).not.toBe(release.projectileId);

    const hiddenFlood: RangedEvent[] = Array.from({ length: 300 }, (_, index) => ({
      kind: 'release' as const,
      eventId: `hidden-event-${index}`,
      projectileId: `hidden-arrow-${index}`,
      tick: 21,
      positionMeters: { x: 0, y: 1.5, z: -10 },
      shooterId: 'red',
    }));
    projection.capture(
      21,
      createVisualFrame(21, entities, createObstacleVisibilityGeometry([])),
      entities,
      [],
      hiddenFlood,
    );
    expect(projection.observeRanged('blue')).toEqual([published]);
  });

  it('keeps projectile aliases stable through hidden flight and reveals release time only when seen', () => {
    const blue = warrior('blue', 'blue', 0, 0);
    const red = warrior('red', 'red', 0, 5);
    const entities = [blue, red];
    const projection = new ObservationProjection();
    const visibleFrame = createVisualFrame(5, entities, createObstacleVisibilityGeometry([]));
    projection.capture(5, visibleFrame, entities, [], []);
    projection.publishProjectiles(visibleFrame, [
      arrow('a-hidden-global-arrow', -4),
      arrow('global-arrow', 4),
    ]);
    const first = projection.observeProjectiles('blue')[0];
    expect(first.projectileId).toBe('observed-projectile-1');
    expect(first).toMatchObject({ firstObservedTick: 5, observedTick: 5 });
    expect(first).not.toHaveProperty('releasedTick');

    blue.facingRadians = Math.PI;
    const hiddenFrame = createVisualFrame(6, entities, createObstacleVisibilityGeometry([]));
    projection.capture(6, hiddenFrame, entities, [], []);
    projection.publishProjectiles(hiddenFrame, [arrow('global-arrow', 4)]);
    expect(projection.observeProjectiles('blue')).toEqual([]);

    blue.facingRadians = 0;
    const visibleAgain = createVisualFrame(7, entities, createObstacleVisibilityGeometry([]));
    projection.capture(7, visibleAgain, entities, [], []);
    projection.publishProjectiles(visibleAgain, [arrow('global-arrow', 4)]);
    expect(projection.observeProjectiles('blue')[0]).toMatchObject({
      projectileId: first.projectileId,
      firstObservedTick: 5,
      observedTick: 7,
    });

    const releaseProjection = new ObservationProjection();
    const release: RangedEvent = {
      kind: 'release',
      eventId: 'release-event',
      projectileId: 'released-arrow',
      tick: 7,
      positionMeters: { x: 0, y: 1.5, z: 1 },
      shooterId: 'blue',
    };
    releaseProjection.capture(7, visibleAgain, entities, [], [release]);
    const laterFrame = createVisualFrame(9, entities, createObstacleVisibilityGeometry([]));
    releaseProjection.publishProjectiles(laterFrame, [arrow('released-arrow', 2, 7)]);
    expect(releaseProjection.observeProjectiles('blue')[0]).toMatchObject({
      releasedTick: 7,
      firstObservedTick: 7,
      observedTick: 9,
    });
  });

  it('redacts hidden ranged identities and impact details while preserving aliases', () => {
    const blue = warrior('blue', 'blue', 0, 0);
    const hiddenTarget = warrior('hidden-target', 'red', 0, -5);
    const entities = [blue, hiddenTarget];
    const frame = createVisualFrame(30, entities, createObstacleVisibilityGeometry([]));
    const projection = new ObservationProjection();
    const release: RangedEvent = {
      kind: 'release',
      eventId: 'release',
      projectileId: 'arrow',
      tick: 30,
      positionMeters: { x: 0, y: 1.5, z: 1 },
      shooterId: 'blue',
    };
    const impact: RangedEvent = {
      kind: 'impact',
      eventId: 'impact',
      projectileId: 'arrow',
      tick: 30,
      positionMeters: { x: 0, y: 1, z: 2 },
      result: 'body-hit',
      targetId: 'hidden-target',
      region: 'torso',
      friendlyFire: false,
    };
    projection.capture(30, frame, entities, [], [release, impact]);
    const [observedRelease, observedImpact] = projection.observeRanged('blue');
    expect(observedImpact.projectileId).toBe(observedRelease.projectileId);
    expect(observedImpact).not.toHaveProperty('targetId');
    expect(observedImpact).not.toHaveProperty('region');
    expect(observedImpact).not.toHaveProperty('friendlyFire');

    projection.capture(
      31,
      createVisualFrame(31, entities, createObstacleVisibilityGeometry([])),
      entities,
      [],
      [{ ...impact, eventId: 'expired', tick: 31, result: 'expired' }],
    );
    expect(projection.observeRanged('blue')).toHaveLength(2);

    const detached = projection.observeRanged('blue');
    detached[0].positionMeters.z = 999;
    expect(projection.observeRanged('blue')[0].positionMeters.z).toBe(1);
  });
});
