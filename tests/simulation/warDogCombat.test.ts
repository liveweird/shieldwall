import { describe, expect, it } from 'vitest';

import type {
  AnimalReplayState,
  LivingEntity,
  MeleeEvent,
} from '../../packages/contracts/src/index.js';
import { WarDogSystem } from '../../packages/simulation/src/warDogs.js';

function person(entityId: string, factionId: string, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z },
    facingRadians: 0,
    condition: {
      stamina: 1,
      wounds: [],
      bloodLossFraction: 0,
      incapacitated: false,
      morale: 1,
    },
  };
}

function attackingDog(): AnimalReplayState {
  return {
    entityId: 'reed-dog',
    profileId: 'dog-v1',
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    activity: 'attacking',
    gait: 'stand',
    speedMetersPerSecond: 0,
    staminaFraction: 1,
    fearFraction: 0,
    injuryFraction: 0,
    nextWaypointIndex: 0,
    restUntilTick: 0,
  };
}

describe('S27 war dog contact geometry', () => {
  it('does not deliver a committed bite through an intervening body', () => {
    const handler = person('reed-handler', 'reed', -2);
    handler.capabilities.push('handle-war-dog');
    const target = person('hill-target', 'hill', 1.1);
    const dog = attackingDog();
    const system = new WarDogSystem([
      { handlerEntityId: handler.entityId, dogEntityId: dog.entityId },
    ]);
    system.command('release', handler.entityId, dog.entityId);
    system.controls(1, new Map([[handler.entityId, handler]]), [dog], [target], () => true);
    expect(system.states[0]).toMatchObject({ targetEntityId: target.entityId, impactTick: 10 });

    const blocker = person('hill-blocker', 'hill', 0.62);
    const events: MeleeEvent[] = [];
    const proposals = system.resolveAttacks(
      10,
      [dog],
      new Map([[handler.entityId, handler]]),
      [handler, blocker, target],
      [],
      undefined,
      () => true,
      (event) => events.push(event),
    );

    expect(proposals).toEqual([]);
    expect(events).toEqual([
      expect.objectContaining({
        attackerId: dog.entityId,
        targetId: target.entityId,
        result: 'obstructed',
      }),
    ]);
  });

  it('cancels a committed bite during forced rest even after stamina starts to recover', () => {
    const handler = person('reed-handler', 'reed', -2);
    const target = person('hill-target', 'hill', 1.1);
    const dog = attackingDog();
    const handlers = new Map([[handler.entityId, handler]]);
    const system = new WarDogSystem([
      { handlerEntityId: handler.entityId, dogEntityId: dog.entityId },
    ]);
    system.command('release', handler.entityId, dog.entityId);
    system.controls(1, handlers, [dog], [target], () => true);
    expect(system.states[0].impactTick).toBe(10);
    expect(
      system.resolveAttacks(
        10,
        [{ ...dog, restUntilTick: 76, staminaFraction: 0.3 }],
        handlers,
        [target],
        [],
        undefined,
        () => true,
      ),
    ).toEqual([]);
    expect(system.states[0]).not.toHaveProperty('targetEntityId');
  });
});
