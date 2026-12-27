import type {
  AnimalReplayState,
  DogHandlerAssociation,
  GroundPointMeters,
  LivingEntity,
  MeleeEvent,
  WarDogObservation,
  WarDogReplayState,
} from '../../contracts/src/index.js';
import type { AnimalRidingInput } from './animals.js';
import { animalProfile } from './animalProfiles.js';
import type { DamageProposal } from './combatDamage.js';
import { isIncapacitated } from './combatDamage.js';
import {
  bodyAimPoint,
  fallenBodyContact,
  firstAnimalBodyContact,
  firstBodyContact,
  obstacleContact,
  shieldContact,
  shieldCoverageRadius,
  type Segment3,
} from './meleeGeometry.js';
import { canFollowOrders } from './morale.js';
import type { TerrainModel } from './terrain.js';

const COMMAND_RANGE_METERS = 16;
const FOLLOW_DISTANCE_METERS = 1.35;
const BITE_APPROACH_METERS = 1.08;
const BITE_REACH_METERS = 1.2;
const BITE_WIND_UP_TICKS = 9;
const BITE_RECOVERY_TICKS = 21;
const BITE_SEVERITY = 0.22;

interface MutableWarDog {
  readonly handlerEntityId: string;
  readonly dogEntityId: string;
  mode: WarDogReplayState['mode'];
  targetEntityId?: string;
  impactTick?: number;
  recoveryUntilTick?: number;
  attackSequence: number;
}

export type WarDogAction = 'follow' | 'hold' | 'release' | 'recall';

function horizontalDistance(left: GroundPointMeters, right: GroundPointMeters): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function activeHandler(handler: LivingEntity | undefined): handler is LivingEntity {
  return (
    handler !== undefined && handler.condition?.incapacitated !== true && canFollowOrders(handler)
  );
}

function frightened(dog: AnimalReplayState): boolean {
  return (
    dog.activity === 'fleeing' ||
    dog.fearFraction >= animalProfile(dog.profileId).condition.flightFearFraction
  );
}

function needsRest(dog: AnimalReplayState): boolean {
  return (
    dog.restUntilTick > 0 ||
    dog.staminaFraction <= animalProfile(dog.profileId).condition.forcedRestStaminaFraction
  );
}

function commandMode(action: WarDogAction): WarDogReplayState['mode'] {
  switch (action) {
    case 'follow':
      return 'following';
    case 'hold':
      return 'holding';
    case 'release':
      return 'released';
    case 'recall':
      return 'recalling';
  }
}

function clearAttack(state: MutableWarDog): void {
  state.targetEntityId = undefined;
  state.impactTick = undefined;
  state.recoveryUntilTick = undefined;
}

function approachPoint(dog: AnimalReplayState, target: GroundPointMeters): GroundPointMeters {
  const dx = dog.positionMeters.x - target.x;
  const dz = dog.positionMeters.z - target.z;
  const length = Math.hypot(dx, dz);
  const fallbackX = Math.sin(dog.facingRadians + Math.PI);
  const fallbackZ = Math.cos(dog.facingRadians + Math.PI);
  return {
    x: target.x + (length > 1e-9 ? dx / length : fallbackX) * BITE_APPROACH_METERS,
    z: target.z + (length > 1e-9 ? dz / length : fallbackZ) * BITE_APPROACH_METERS,
  };
}

/** Fixed-tick command and attack state for trained dogs. AnimalSystem remains pose authority. */
export class WarDogSystem {
  private readonly dogs = new Map<string, MutableWarDog>();

  constructor(associations: readonly DogHandlerAssociation[]) {
    for (const association of [...associations].sort((a, b) =>
      a.dogEntityId < b.dogEntityId ? -1 : a.dogEntityId > b.dogEntityId ? 1 : 0,
    )) {
      if (this.dogs.has(association.dogEntityId))
        throw new RangeError(`Dog ${association.dogEntityId} has more than one handler.`);
      this.dogs.set(association.dogEntityId, {
        ...association,
        mode: 'following',
        attackSequence: 0,
      });
    }
  }

  get states(): readonly WarDogReplayState[] {
    return [...this.dogs.values()].map((state) => ({
      handlerEntityId: state.handlerEntityId,
      dogEntityId: state.dogEntityId,
      mode: state.mode,
      ...(state.targetEntityId ? { targetEntityId: state.targetEntityId } : {}),
      ...(state.impactTick !== undefined ? { impactTick: state.impactTick } : {}),
      ...(state.recoveryUntilTick !== undefined
        ? { recoveryUntilTick: state.recoveryUntilTick }
        : {}),
      attackSequence: state.attackSequence,
    }));
  }

  has(handlerEntityId: string, dogEntityId: string): boolean {
    const state = this.dogs.get(dogEntityId);
    return state?.handlerEntityId === handlerEntityId;
  }

  commandAvailable(
    handlerEntityId: string,
    dogEntityId: string,
    handlers: ReadonlyMap<string, LivingEntity>,
    animals: readonly AnimalReplayState[],
  ): boolean {
    const state = this.dogs.get(dogEntityId);
    const handler = handlers.get(handlerEntityId);
    const dog = animals.find(({ entityId }) => entityId === dogEntityId);
    return (
      state?.handlerEntityId === handlerEntityId &&
      activeHandler(handler) &&
      dog?.profileId === 'dog-v1' &&
      dog.activity !== 'incapacitated' &&
      !frightened(dog) &&
      horizontalDistance(handler.positionMeters, dog.positionMeters) <= COMMAND_RANGE_METERS
    );
  }

  command(action: WarDogAction, handlerEntityId: string, dogEntityId: string): void {
    const state = this.dogs.get(dogEntityId);
    if (state?.handlerEntityId !== handlerEntityId)
      throw new RangeError(`Dog ${dogEntityId} is not handled by ${handlerEntityId}.`);
    state.mode = commandMode(action);
    clearAttack(state);
  }

  controls(
    tick: number,
    handlers: ReadonlyMap<string, LivingEntity>,
    animals: readonly AnimalReplayState[],
    targets: readonly LivingEntity[],
    canSeeTarget: (dog: AnimalReplayState, target: LivingEntity) => boolean,
  ): ReadonlyMap<string, AnimalRidingInput> {
    const controls = new Map<string, AnimalRidingInput>();
    const animalsById = new Map(animals.map((animal) => [animal.entityId, animal]));
    for (const state of this.dogs.values()) {
      const handler = handlers.get(state.handlerEntityId);
      const dog = animalsById.get(state.dogEntityId);
      if (!dog) continue;
      if (!activeHandler(handler) || dog.activity === 'incapacitated') {
        state.mode = 'separated';
        clearAttack(state);
        continue;
      }
      if (frightened(dog) || (state.mode === 'released' && needsRest(dog))) {
        clearAttack(state);
        continue;
      }
      if (state.mode === 'separated') continue;

      if (state.mode === 'released') {
        const current = targets.find(({ entityId }) => entityId === state.targetEntityId);
        const visibleOpponent = (candidate: LivingEntity) =>
          candidate.factionId !== handler.factionId &&
          candidate.condition?.incapacitated !== true &&
          canSeeTarget(dog, candidate);
        const target =
          current && visibleOpponent(current)
            ? current
            : targets.filter(visibleOpponent).sort((left, right) => {
                const distance =
                  horizontalDistance(dog.positionMeters, left.positionMeters) -
                  horizontalDistance(dog.positionMeters, right.positionMeters);
                return distance || (left.entityId < right.entityId ? -1 : 1);
              })[0];
        if (state.targetEntityId !== target?.entityId) clearAttack(state);
        state.targetEntityId = target?.entityId;
        if (!target) {
          clearAttack(state);
          controls.set(state.dogEntityId, {
            gait: 'trot',
            riderLoadKg: 0,
            holding: true,
            facingRadians: dog.facingRadians + Math.PI / 2,
            controlledActivity: 'resting',
          });
          continue;
        }
        const inReach =
          horizontalDistance(dog.positionMeters, target.positionMeters) <= BITE_REACH_METERS;
        if (
          inReach &&
          state.impactTick === undefined &&
          (state.recoveryUntilTick === undefined || tick >= state.recoveryUntilTick)
        ) {
          state.impactTick = tick + BITE_WIND_UP_TICKS;
          state.recoveryUntilTick = state.impactTick + BITE_RECOVERY_TICKS;
        }
        controls.set(state.dogEntityId, {
          destinationMeters: inReach ? undefined : approachPoint(dog, target.positionMeters),
          gait: 'trot',
          riderLoadKg: 0,
          holding: inReach,
          controlledActivity: state.impactTick !== undefined ? 'attacking' : 'roaming',
        });
        continue;
      }

      const recalling = state.mode === 'recalling';
      const behind = {
        x: handler.positionMeters.x - Math.sin(handler.facingRadians) * FOLLOW_DISTANCE_METERS,
        z: handler.positionMeters.z - Math.cos(handler.facingRadians) * FOLLOW_DISTANCE_METERS,
      };
      const destination = recalling ? approachPoint(dog, handler.positionMeters) : behind;
      const reached = recalling
        ? horizontalDistance(dog.positionMeters, handler.positionMeters) <= BITE_REACH_METERS
        : horizontalDistance(dog.positionMeters, destination) <= FOLLOW_DISTANCE_METERS * 0.55;
      if (recalling && reached) state.mode = 'following';
      controls.set(state.dogEntityId, {
        destinationMeters: state.mode === 'holding' || reached ? undefined : destination,
        gait: reached ? 'walk' : 'trot',
        riderLoadKg: 0,
        holding: state.mode === 'holding' || reached,
        ...(reached ? { facingRadians: handler.facingRadians } : {}),
        controlledActivity: state.mode === 'holding' || reached ? 'resting' : 'roaming',
      });
    }
    return controls;
  }

  reconcileConditions(
    handlers: ReadonlyMap<string, LivingEntity>,
    animals: readonly AnimalReplayState[],
  ): void {
    for (const dog of animals) {
      const state = this.dogs.get(dog.entityId);
      if (!state) continue;
      if (!activeHandler(handlers.get(state.handlerEntityId)) || dog.activity === 'incapacitated') {
        state.mode = 'separated';
        clearAttack(state);
      } else if (frightened(dog) || needsRest(dog)) {
        clearAttack(state);
      }
    }
  }

  resolveAttacks(
    tick: number,
    animals: readonly AnimalReplayState[],
    handlers: ReadonlyMap<string, LivingEntity>,
    targets: readonly LivingEntity[],
    obstacles: readonly import('../../contracts/src/index.js').ArenaObstacle[],
    terrain: TerrainModel | undefined,
    canSeeTarget: (dog: AnimalReplayState, target: LivingEntity) => boolean,
    onEvent?: (event: MeleeEvent) => void,
  ): readonly DamageProposal[] {
    const animalsById = new Map(animals.map((animal) => [animal.entityId, animal]));
    const targetsById = new Map(targets.map((target) => [target.entityId, target]));
    const proposals: DamageProposal[] = [];
    for (const state of this.dogs.values()) {
      if (state.mode !== 'released' || state.impactTick !== tick || !state.targetEntityId) continue;
      state.impactTick = undefined;
      if (!activeHandler(handlers.get(state.handlerEntityId))) {
        state.mode = 'separated';
        clearAttack(state);
        continue;
      }
      const dog = animalsById.get(state.dogEntityId);
      const target = targetsById.get(state.targetEntityId);
      if (!dog || !target || target.condition?.incapacitated === true) continue;
      const profile = animalProfile(dog.profileId);
      if (
        dog.activity !== 'attacking' ||
        frightened(dog) ||
        needsRest(dog) ||
        dog.injuryFraction >= profile.condition.incapacityInjuryFraction
      ) {
        clearAttack(state);
        continue;
      }
      if (!canSeeTarget(dog, target)) {
        clearAttack(state);
        continue;
      }
      if (horizontalDistance(dog.positionMeters, target.positionMeters) > BITE_REACH_METERS) {
        onEvent?.({
          tick,
          attackerId: state.dogEntityId,
          targetId: target.entityId,
          result: 'miss',
        });
        continue;
      }
      const fx = Math.sin(dog.facingRadians);
      const fz = Math.cos(dog.facingRadians);
      const segment: Segment3 = {
        from: {
          x: dog.positionMeters.x + fx * 0.22,
          y: dog.positionMeters.y + 0.43,
          z: dog.positionMeters.z + fz * 0.22,
        },
        to: bodyAimPoint(target, 'left-leg'),
      };
      const contacts: Array<{
        distanceFraction: number;
        position: import('../../contracts/src/index.js').PositionMeters;
        kind: 'obstacle' | 'corpse' | 'shield' | 'body' | 'animal';
        entityId?: string;
        region?: import('../../contracts/src/index.js').WoundRegion;
      }> = [];
      const ground = terrain?.firstGroundContact(segment);
      if (ground) contacts.push({ ...ground, kind: 'obstacle' });
      for (const obstacle of obstacles) {
        const contact = obstacleContact(segment, obstacle);
        if (contact) contacts.push({ ...contact, kind: 'obstacle' });
      }
      for (const entity of targets) {
        if (isIncapacitated(entity.condition ?? { stamina: 1, wounds: [] })) {
          const corpse = fallenBodyContact(segment, entity);
          if (corpse) contacts.push({ ...corpse, kind: 'corpse', entityId: entity.entityId });
          continue;
        }
        const coverage = shieldCoverageRadius(entity);
        const shield = coverage > 0 ? shieldContact(segment, entity, coverage) : undefined;
        if (shield) contacts.push({ ...shield, kind: 'shield', entityId: entity.entityId });
        const body = firstBodyContact(segment, entity);
        if (body)
          contacts.push({
            ...body,
            kind: 'body',
            entityId: entity.entityId,
            region: body.region,
          });
      }
      for (const animal of animals) {
        if (animal.entityId === dog.entityId) continue;
        const body = firstAnimalBodyContact(segment, animal);
        if (body)
          contacts.push({
            ...body,
            kind: 'animal',
            entityId: animal.entityId,
            region: body.region,
          });
      }
      const priorities = { obstacle: 0, corpse: 1, shield: 2, body: 3, animal: 3 } as const;
      contacts.sort(
        (left, right) =>
          left.distanceFraction - right.distanceFraction ||
          priorities[left.kind] - priorities[right.kind],
      );
      const first = contacts[0];
      if (!first) {
        onEvent?.({
          tick,
          attackerId: state.dogEntityId,
          targetId: target.entityId,
          result: 'miss',
        });
        continue;
      }
      if (first.kind === 'shield' && first.entityId === target.entityId) {
        onEvent?.({
          tick,
          attackerId: state.dogEntityId,
          targetId: target.entityId,
          result: 'shield-block',
          contactPositionMeters: first.position,
        });
        continue;
      }
      if (first.kind !== 'body' || first.entityId !== target.entityId || !first.region) {
        onEvent?.({
          tick,
          attackerId: state.dogEntityId,
          targetId: target.entityId,
          result: 'obstructed',
          contactPositionMeters: first.position,
        });
        continue;
      }
      proposals.push({
        sourceKind: 'animal',
        sourceId: state.dogEntityId,
        attackerId: state.dogEntityId,
        targetId: target.entityId,
        sequence: state.attackSequence,
        region: first.region,
        kind: 'puncture',
        severity: BITE_SEVERITY,
      });
      state.attackSequence += 1;
      onEvent?.({
        tick,
        attackerId: state.dogEntityId,
        targetId: target.entityId,
        result: 'hit',
        region: first.region,
        contactPositionMeters: first.position,
      });
    }
    return proposals;
  }

  observations(
    factionId: string,
    handlers: ReadonlyMap<string, LivingEntity>,
    animals: readonly AnimalReplayState[],
  ): readonly WarDogObservation[] {
    const animalsById = new Map(animals.map((animal) => [animal.entityId, animal]));
    return [...this.dogs.values()].flatMap((state) => {
      const handler = handlers.get(state.handlerEntityId);
      const dog = animalsById.get(state.dogEntityId);
      if (!handler || handler.factionId !== factionId || !dog) return [];
      return [
        {
          handlerEntityId: state.handlerEntityId,
          dogEntityId: state.dogEntityId,
          mode: state.mode,
          staminaFraction: dog.staminaFraction,
          fearFraction: dog.fearFraction,
          injuryFraction: dog.injuryFraction,
          canCommand: this.commandAvailable(
            state.handlerEntityId,
            state.dogEntityId,
            handlers,
            animals,
          ),
        },
      ];
    });
  }
}
