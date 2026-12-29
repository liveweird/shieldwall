import type {
  Command,
  CourierAssociation,
  CourierOrderDelivery,
  CourierReturn,
  Identifier,
  MergeDeliveryReceiver,
  PositionMeters,
  Tick,
  VoiceCommander,
} from '../../contracts/src/index.js';
import type { DeliverableOrder } from './orderDelivery.js';

export const COURIER_DELIVERY_DEADLINE_TICKS = 900;
export const COURIER_RETURN_DEADLINE_TICKS = 900;
export const COURIER_TRANSFER_DISTANCE_METERS = 2;
export const COURIER_TRANSFER_HEIGHT_METERS = 1.6;
export const COURIER_PURSUIT_REPLAN_TICKS = 15;

interface Reservation {
  readonly command: Command & { order: DeliverableOrder; delivery: 'courier' };
  readonly commander: VoiceCommander;
  readonly courier: CourierAssociation;
  courierGroupRevision?: number;
  delivery?: CourierOrderDelivery;
  handoffMeters?: PositionMeters;
}

interface ReturnAssignment {
  readonly handoffMeters: PositionMeters;
  state: CourierReturn;
}

export type CourierCancellationReason =
  'courier-unavailable' | 'receiver-unavailable' | 'delivery-unavailable';

export interface CourierDeliveryEvent {
  readonly factionId: Identifier;
  readonly commandId: Identifier;
  readonly delivery: CourierOrderDelivery;
  readonly handoffMeters?: PositionMeters;
  readonly status: 'delivered' | 'failed' | 'cancelled';
  readonly reason?: CourierCancellationReason | 'delivery-failed' | 'delivery-cancelled';
}

function key(factionId: Identifier, commandId: Identifier): string {
  return `${factionId}\u0000${commandId}`;
}

function finalDelivery(
  delivery: CourierOrderDelivery,
  status: 'delivered' | 'failed' | 'cancelled',
  tick: Tick,
): CourierOrderDelivery {
  return Object.freeze({ ...delivery, status, finishedTick: tick });
}

/** Faction-scoped courier assignments and bounded own-faction history. */
export class CourierDeliverySystem {
  private readonly commanders = new Map<Identifier, VoiceCommander>();
  private readonly couriers = new Map<Identifier, CourierAssociation>();
  private readonly reservations = new Map<string, Reservation>();
  private readonly activeByFaction = new Map<Identifier, Identifier>();
  private readonly historyByFaction = new Map<Identifier, CourierOrderDelivery[]>();
  private readonly returnsByFaction = new Map<Identifier, ReturnAssignment>();

  constructor(commanders: readonly VoiceCommander[], couriers: readonly CourierAssociation[]) {
    for (const commander of commanders)
      this.commanders.set(commander.factionId, Object.freeze({ ...commander }));
    for (const courier of couriers)
      this.couriers.set(courier.factionId, Object.freeze({ ...courier }));
  }

  courier(factionId: Identifier): CourierAssociation | undefined {
    return this.couriers.get(factionId);
  }

  replaceCommander(factionId: Identifier, commander: VoiceCommander | undefined): void {
    if (commander) this.commanders.set(factionId, Object.freeze({ ...commander }));
    else this.commanders.delete(factionId);
  }

  activeForFaction(factionId: Identifier): Identifier | undefined {
    return this.activeByFaction.get(factionId);
  }

  returning(factionId: Identifier): ReturnAssignment | undefined {
    const assignment = this.returnsByFaction.get(factionId);
    return assignment?.state.status === 'returning' ? assignment : undefined;
  }

  returnObservation(factionId: Identifier): CourierReturn | undefined {
    const state = this.returnsByFaction.get(factionId)?.state;
    return state && structuredClone(state);
  }

  startReturn(
    event: CourierDeliveryEvent,
    destinationMeters: PositionMeters,
    target: CourierReturn['target'],
    tick: Tick,
    targetCommanderEntityId?: Identifier,
  ): void {
    this.returnsByFaction.set(event.factionId, {
      handoffMeters: event.handoffMeters!,
      state: {
        commandId: event.commandId,
        courierEntityId: event.delivery.courierEntityId,
        commanderEntityId: event.delivery.commanderEntityId,
        destinationMeters: structuredClone(destinationMeters),
        target,
        ...(targetCommanderEntityId === undefined ? {} : { targetCommanderEntityId }),
        startTick: tick,
        deadlineTick: tick + COURIER_RETURN_DEADLINE_TICKS - 1,
        status: 'returning',
      },
    });
  }

  updateReturnPlan(
    factionId: Identifier,
    destinationMeters: PositionMeters,
    target: CourierReturn['target'],
    targetCommanderEntityId?: Identifier,
  ): void {
    const assignment = this.returning(factionId)!;
    assignment.state = {
      ...assignment.state,
      destinationMeters: structuredClone(destinationMeters),
      target,
    };
    if (targetCommanderEntityId === undefined) delete assignment.state.targetCommanderEntityId;
    else assignment.state.targetCommanderEntityId = targetCommanderEntityId;
  }

  finishReturn(
    factionId: Identifier,
    status: Exclude<CourierReturn['status'], 'returning'>,
    tick: Tick,
  ): void {
    const assignment = this.returning(factionId);
    if (assignment) assignment.state = { ...assignment.state, status, finishedTick: tick };
  }

  reserve(command: Command & { order: DeliverableOrder; delivery: 'courier' }): void {
    const factionId = command.issuerFactionId;
    this.reservations.set(key(factionId, command.commandId), {
      command: structuredClone(command),
      commander: this.commanders.get(factionId)!,
      courier: this.couriers.get(factionId)!,
    });
    this.activeByFaction.set(factionId, command.commandId);
  }

  reservation(factionId: Identifier, commandId: Identifier): Reservation | undefined {
    return this.reservations.get(key(factionId, commandId));
  }

  start(
    factionId: Identifier,
    commandId: Identifier,
    courierGroupRevision: number,
    receiverEntityId: Identifier,
    recipientGroupRevision: number,
    rendezvousMeters: PositionMeters,
    tick: Tick,
    handoffMeters?: PositionMeters,
    sourceReceiver?: MergeDeliveryReceiver,
  ): CourierOrderDelivery | undefined {
    const reservation = this.reservation(factionId, commandId);
    if (!reservation || reservation.delivery) return undefined;
    reservation.courierGroupRevision = courierGroupRevision;
    if (handoffMeters) reservation.handoffMeters = structuredClone(handoffMeters);
    reservation.delivery = Object.freeze({
      commandId,
      recipientGroupId: reservation.command.groupId,
      recipientGroupRevision,
      commanderEntityId: reservation.commander.entityId,
      courierEntityId: reservation.courier.entityId,
      receiverEntityId,
      ...(sourceReceiver ? { sourceReceiver } : {}),
      rendezvousMeters: structuredClone(rendezvousMeters),
      startTick: tick,
      deadlineTick: tick + COURIER_DELIVERY_DEADLINE_TICKS - 1,
      status: 'outbound',
    });
    this.appendHistory(factionId, reservation.delivery);
    return reservation.delivery;
  }

  cancel(
    factionId: Identifier,
    commandId: Identifier,
    tick: Tick,
    reason: CourierCancellationReason | 'delivery-cancelled',
  ): CourierDeliveryEvent | undefined {
    const reservation = this.reservation(factionId, commandId);
    if (!reservation) return undefined;
    const delivery = reservation.delivery;
    if (delivery) {
      const final = finalDelivery(delivery, 'cancelled', tick);
      this.replaceHistory(factionId, final);
      this.release(reservation);
      return {
        factionId,
        commandId,
        delivery: final,
        handoffMeters: reservation.handoffMeters,
        status: 'cancelled',
        reason,
      };
    }
    this.release(reservation);
    return undefined;
  }

  fail(
    factionId: Identifier,
    commandId: Identifier,
    tick: Tick,
    reason: CourierCancellationReason | 'delivery-failed' = 'delivery-failed',
  ): CourierDeliveryEvent | undefined {
    const reservation = this.reservation(factionId, commandId);
    if (!reservation?.delivery) return undefined;
    const final = finalDelivery(reservation.delivery, 'failed', tick);
    this.replaceHistory(factionId, final);
    this.release(reservation);
    return {
      factionId,
      commandId,
      delivery: final,
      handoffMeters: reservation.handoffMeters,
      status: 'failed',
      reason,
    };
  }

  advance(
    tick: Tick,
    eligibility: (reservation: Reservation) => CourierCancellationReason | undefined,
    received: (delivery: CourierOrderDelivery) => boolean,
    pursue?: (
      delivery: CourierOrderDelivery,
      courierGroupId: Identifier,
    ) => PositionMeters | undefined,
    startSourceLeg?: (delivery: CourierOrderDelivery, courierGroupId: Identifier) => PositionMeters,
  ): CourierDeliveryEvent[] {
    const events: CourierDeliveryEvent[] = [];
    for (const reservation of [...this.reservations.values()]) {
      const delivery = reservation.delivery;
      if (!delivery || delivery.startTick > tick) continue;
      const reason = eligibility(reservation);
      if (reason) {
        const event = this.fail(
          reservation.command.issuerFactionId,
          delivery.commandId,
          tick,
          reason,
        );
        if (event) events.push(event);
        continue;
      }
      const inRange = received(delivery);
      const needsTargetAcknowledgment =
        delivery.sourceReceiver !== undefined && delivery.targetAcknowledgedTick === undefined;
      if (inRange && !needsTargetAcknowledgment) {
        const final = finalDelivery(delivery, 'delivered', tick);
        this.replaceHistory(reservation.command.issuerFactionId, final);
        this.release(reservation);
        events.push({
          factionId: reservation.command.issuerFactionId,
          commandId: delivery.commandId,
          delivery: final,
          handoffMeters: reservation.handoffMeters,
          status: 'delivered',
        });
      } else if (tick >= delivery.deadlineTick) {
        const final = finalDelivery(delivery, 'failed', tick);
        this.replaceHistory(reservation.command.issuerFactionId, final);
        this.release(reservation);
        events.push({
          factionId: reservation.command.issuerFactionId,
          commandId: delivery.commandId,
          delivery: final,
          handoffMeters: reservation.handoffMeters,
          status: 'failed',
          reason: 'delivery-failed',
        });
      } else if (inRange && needsTargetAcknowledgment) {
        reservation.delivery = Object.freeze({
          ...delivery,
          targetAcknowledgedTick: tick,
          rendezvousMeters: startSourceLeg!(delivery, reservation.courier.groupId),
        });
        this.replaceHistory(reservation.command.issuerFactionId, reservation.delivery);
      } else if (pursue && (tick - delivery.startTick) % COURIER_PURSUIT_REPLAN_TICKS === 0) {
        const rendezvousMeters = pursue(delivery, reservation.courier.groupId);
        if (rendezvousMeters) {
          reservation.delivery = Object.freeze({ ...delivery, rendezvousMeters });
          this.replaceHistory(reservation.command.issuerFactionId, reservation.delivery);
        }
      }
    }
    return events;
  }

  deliveries(factionId: Identifier): CourierOrderDelivery[] {
    return (this.historyByFaction.get(factionId) ?? []).map((delivery) =>
      structuredClone(delivery),
    );
  }

  private appendHistory(factionId: Identifier, delivery: CourierOrderDelivery): void {
    const history = this.historyByFaction.get(factionId) ?? [];
    history.push(delivery);
    if (history.length > 8) history.splice(0, history.length - 8);
    this.historyByFaction.set(factionId, history);
  }

  private replaceHistory(factionId: Identifier, delivery: CourierOrderDelivery): void {
    const history = this.historyByFaction.get(factionId)!;
    const index = history.findIndex(({ commandId }) => commandId === delivery.commandId);
    history[index] = delivery;
  }

  private release(reservation: Reservation): void {
    const factionId = reservation.command.issuerFactionId;
    this.reservations.delete(key(factionId, reservation.command.commandId));
    if (this.activeByFaction.get(factionId) === reservation.command.commandId)
      this.activeByFaction.delete(factionId);
  }
}
