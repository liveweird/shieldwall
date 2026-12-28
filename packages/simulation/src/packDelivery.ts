import type {
  AnimalReplayState,
  GroundPackContact,
  LivingEntity,
  PackDeliveryBay,
  PackDeliveryDefinition,
  PackDeliveryReplayState,
  PackGear,
  PositionMeters,
} from '../../contracts/src/index.js';
import type { AnimalLeadInput } from './animals.js';
import type { VisualFrame } from './perception.js';

const TRANSFER_TICKS = 60;
const SERVICE_TOLERANCE_METERS = 0.12;
const LEAD_APPROACH_METERS = 3;
const TACK_MASS_KG = 10;
const MAX_TOTAL_MASS_KG = 100;
const MAX_SIDE_MASS_KG = 45;

function planarDistance(left: PositionMeters, right: { x: number; z: number }): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function atServicePoint(camel: AnimalReplayState, handler: LivingEntity, bay: PackDeliveryBay) {
  const facingDelta = camel.facingRadians - bay.facingRadians;
  return (
    camel.speedMetersPerSecond === 0 &&
    Math.abs(Math.atan2(Math.sin(facingDelta), Math.cos(facingDelta))) <= 1e-8 &&
    planarDistance(camel.positionMeters, bay.camelPositionMeters) <= SERVICE_TOLERANCE_METERS &&
    planarDistance(handler.positionMeters, bay.handlerPositionMeters) <= SERVICE_TOLERANCE_METERS
  );
}

function copyState(state: PackDeliveryReplayState): PackDeliveryReplayState {
  return { ...state };
}

export class PackDeliverySystem {
  private state: PackDeliveryReplayState = {
    phase: 'approach',
    location: 'source',
    led: true,
    posture: 'standing',
    clearTicks: 0,
    routeIndex: 0,
  };

  constructor(readonly definition: PackDeliveryDefinition) {
    if (
      definition.leftMassKg <= 0 ||
      definition.leftMassKg !== definition.rightMassKg ||
      definition.leftMassKg > MAX_SIDE_MASS_KG ||
      definition.leftMassKg + definition.rightMassKg + TACK_MASS_KG > MAX_TOTAL_MASS_KG
    )
      throw new RangeError(
        'Pack delivery requires equal positive side loads within the 45 kg side and 100 kg total limits.',
      );
  }

  get current(): PackDeliveryReplayState {
    return copyState(this.state);
  }

  get packGear(): PackGear {
    return { posture: this.state.posture, loaded: this.state.location === 'saddle' };
  }

  get groundLocation(): 'source' | 'destination' | undefined {
    return this.state.location === 'saddle' ? undefined : this.state.location;
  }

  handlerPositionFor(camel: Pick<AnimalReplayState, 'positionMeters' | 'facingRadians'>): {
    x: number;
    z: number;
  } {
    const offset = Math.hypot(
      this.definition.source.handlerPositionMeters.x - this.definition.source.camelPositionMeters.x,
      this.definition.source.handlerPositionMeters.z - this.definition.source.camelPositionMeters.z,
    );
    return {
      x: camel.positionMeters.x - Math.sin(camel.facingRadians) * offset,
      z: camel.positionMeters.z - Math.cos(camel.facingRadians) * offset,
    };
  }

  leadingInput(coupled: AnimalLeadInput['coupled']): AnimalLeadInput | undefined {
    if (!this.state.led || this.state.phase === 'delivered' || this.state.phase === 'failed')
      return undefined;
    const holding = this.state.phase === 'loading' || this.state.phase === 'unloading';
    const target =
      this.state.phase === 'approach'
        ? this.definition.source.camelPositionMeters
        : this.state.phase === 'delivering'
          ? (this.definition.routeMeters[this.state.routeIndex] ??
            this.definition.destination.camelPositionMeters)
          : undefined;
    return {
      ...(target ? { destinationMeters: target } : {}),
      facingRadians:
        this.state.phase === 'approach'
          ? this.definition.source.facingRadians
          : this.definition.destination.facingRadians,
      holding,
      loaded: this.state.location === 'saddle',
      handlerEntityId: this.definition.handlerId,
      coupled,
    };
  }

  advance(
    tick: number,
    camel: AnimalReplayState,
    handler: LivingEntity,
    transferClear: boolean,
    leadClear: boolean,
    flightFearFraction: number,
    forcedRestStaminaFraction: number,
  ): void {
    if (this.state.phase === 'delivered' || this.state.phase === 'failed') return;
    const handlerUnavailable = handler.condition?.incapacitated === true;
    const camelUnavailable = camel.activity === 'incapacitated';
    if (handlerUnavailable || camelUnavailable) {
      this.state = { ...this.state, phase: 'failed', led: false, clearTicks: 0 };
      return;
    }

    const panicked = camel.fearFraction >= flightFearFraction;
    if (panicked) {
      const phase =
        this.state.location === 'source'
          ? 'approach'
          : this.state.location === 'saddle'
            ? 'delivering'
            : this.state.phase;
      this.state = { ...this.state, phase, led: false, posture: 'standing', clearTicks: 0 };
      return;
    }
    const participantsReady =
      camel.restUntilTick === 0 &&
      camel.staminaFraction > forcedRestStaminaFraction &&
      (handler.condition === undefined || handler.condition.stamina > 0);
    if (!this.state.led) {
      const handlerTarget = this.handlerPositionFor(camel);
      if (
        !leadClear ||
        camel.speedMetersPerSecond !== 0 ||
        planarDistance(handler.positionMeters, camel.positionMeters) > LEAD_APPROACH_METERS ||
        planarDistance(handler.positionMeters, handlerTarget) > SERVICE_TOLERANCE_METERS
      )
        return;
      this.state = { ...this.state, led: true };
    }

    if (this.state.phase === 'approach') {
      if (participantsReady && atServicePoint(camel, handler, this.definition.source))
        this.state = { ...this.state, phase: 'loading', posture: 'kneeling', clearTicks: 0 };
      return;
    }

    if (this.state.phase === 'loading' || this.state.phase === 'unloading') {
      const bay =
        this.state.phase === 'loading' ? this.definition.source : this.definition.destination;
      const ready = transferClear && participantsReady && atServicePoint(camel, handler, bay);
      const clearTicks = ready ? this.state.clearTicks + 1 : 0;
      if (clearTicks < TRANSFER_TICKS) {
        this.state = { ...this.state, clearTicks };
        return;
      }
      if (this.state.phase === 'loading') {
        this.state = {
          phase: 'delivering',
          location: 'saddle',
          led: true,
          posture: 'standing',
          clearTicks: 0,
          routeIndex: 0,
        };
      } else {
        this.state = {
          phase: 'delivered',
          location: 'destination',
          led: false,
          posture: 'kneeling',
          clearTicks: 0,
          routeIndex: this.state.routeIndex,
        };
      }
      return;
    }

    let routeIndex = this.state.routeIndex;
    while (
      routeIndex < this.definition.routeMeters.length &&
      planarDistance(camel.positionMeters, this.definition.routeMeters[routeIndex]) <=
        SERVICE_TOLERANCE_METERS
    )
      routeIndex += 1;
    if (routeIndex !== this.state.routeIndex) this.state = { ...this.state, routeIndex };
    if (
      routeIndex === this.definition.routeMeters.length &&
      participantsReady &&
      atServicePoint(camel, handler, this.definition.destination)
    )
      this.state = {
        ...this.state,
        phase: 'unloading',
        posture: 'kneeling',
        clearTicks: 0,
        routeIndex,
      };
  }
}

export class GroundPackContactMemory {
  private readonly contacts = new Map<string, GroundPackContact>();

  capture(
    factionIds: Iterable<string>,
    frame: VisualFrame,
    cargoId: string,
    groundPosition: PositionMeters | undefined,
    camelVisible: (factionId: string) => boolean,
  ): void {
    for (const factionId of factionIds) {
      const previous = this.contacts.get(factionId);
      if (groundPosition && frame.factionSeesPoint(factionId, groundPosition)) {
        this.contacts.set(factionId, {
          cargoId,
          positionMeters: { ...groundPosition },
          observedTick: frame.tick,
          visibility: 'visible',
        });
        continue;
      }
      if (
        groundPosition &&
        previous &&
        (previous.positionMeters.x !== groundPosition.x ||
          previous.positionMeters.y !== groundPosition.y ||
          previous.positionMeters.z !== groundPosition.z) &&
        frame.factionSeesPoint(factionId, previous.positionMeters)
      ) {
        this.contacts.delete(factionId);
        continue;
      }
      if (
        !groundPosition &&
        previous &&
        (frame.factionSeesPoint(factionId, previous.positionMeters) || camelVisible(factionId))
      ) {
        this.contacts.delete(factionId);
        continue;
      }
      if (previous?.visibility === 'visible')
        this.contacts.set(factionId, { ...previous, visibility: 'last-seen' });
    }
  }

  contactsForFaction(factionId: string): GroundPackContact[] {
    const contact = this.contacts.get(factionId);
    return contact ? [{ ...contact, positionMeters: { ...contact.positionMeters } }] : [];
  }
}
