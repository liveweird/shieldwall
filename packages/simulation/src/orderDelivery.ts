import type {
  Command,
  CommandOrder,
  GroupOrder,
  Identifier,
  MergeDeliveryReceiver,
  Tick,
  VoiceCommander,
  VoiceOrderDelivery,
} from '../../contracts/src/index.js';

export type DeliverableOrder = GroupOrder | Extract<CommandOrder, { kind: 'split' | 'merge' }>;

export const VOICE_ORDER_SAMPLE_TICKS = 30;
export const VOICE_ORDER_MAXIMUM_RANGE_METERS = 14;
export const VOICE_ORDER_SAMPLE_HEIGHT_METERS = 1.6;
export const VOICE_ORDER_FACING_HALF_ANGLE_RADIANS = (Math.PI * 5) / 9;

interface Reservation {
  readonly command: Command & { order: DeliverableOrder };
  readonly commander: VoiceCommander;
  commanderGroupRevision?: number;
  delivery?: VoiceOrderDelivery;
  intelligible: boolean;
}

export type VoiceDeliveryCancellationReason =
  'commander-unavailable' | 'receiver-unavailable' | 'delivery-unavailable' | 'delivery-cancelled';

export interface VoiceDeliveryEvent {
  readonly factionId: Identifier;
  readonly commandId: Identifier;
  readonly status: 'delivered' | 'failed' | 'cancelled';
  readonly reason?: VoiceDeliveryCancellationReason | 'delivery-failed';
}

function reservationKey(factionId: Identifier, commandId: Identifier): string {
  return `${factionId}\u0000${commandId}`;
}

function finalDelivery(
  delivery: VoiceOrderDelivery,
  status: 'delivered' | 'failed' | 'cancelled',
  tick: Tick,
): VoiceOrderDelivery {
  return Object.freeze({ ...delivery, status, finishedTick: tick });
}

/** Own-faction delayed voice-order reservations and bounded delivery history. */
export class VoiceOrderDeliverySystem {
  private readonly commanders = new Map<Identifier, VoiceCommander>();
  private readonly reservations = new Map<Identifier, Reservation>();
  private readonly activeByFaction = new Map<Identifier, Identifier>();
  private readonly historyByFaction = new Map<Identifier, VoiceOrderDelivery[]>();

  constructor(commanders: readonly VoiceCommander[]) {
    for (const commander of commanders)
      this.commanders.set(commander.factionId, Object.freeze({ ...commander }));
  }

  commander(factionId: Identifier): VoiceCommander | undefined {
    return this.commanders.get(factionId);
  }

  replaceCommander(factionId: Identifier, commander: VoiceCommander | undefined): void {
    if (commander) this.commanders.set(factionId, Object.freeze({ ...commander }));
    else this.commanders.delete(factionId);
  }

  availability(
    factionId: Identifier,
    recipientGroupId: Identifier,
  ): 'available' | 'replacement' | 'busy' {
    const activeId = this.activeByFaction.get(factionId);
    if (!activeId) return 'available';
    return this.reservations.get(reservationKey(factionId, activeId))!.command.groupId ===
      recipientGroupId
      ? 'replacement'
      : 'busy';
  }

  reserve(command: Command & { order: DeliverableOrder }): Identifier | undefined {
    const commander = this.commanders.get(command.issuerFactionId)!;
    const replaced = this.activeByFaction.get(command.issuerFactionId);
    this.reservations.set(reservationKey(command.issuerFactionId, command.commandId), {
      command: structuredClone(command),
      commander,
      intelligible: true,
    });
    this.activeByFaction.set(command.issuerFactionId, command.commandId);
    return replaced;
  }

  start(
    factionId: Identifier,
    commandId: Identifier,
    commanderGroupRevision: number,
    receiverEntityId: Identifier,
    tick: Tick,
    sourceReceiver?: MergeDeliveryReceiver,
  ): boolean {
    const reservation = this.reservations.get(reservationKey(factionId, commandId));
    if (!reservation || reservation.delivery) return false;
    reservation.commanderGroupRevision = commanderGroupRevision;
    reservation.delivery = Object.freeze({
      commandId,
      recipientGroupId: reservation.command.groupId,
      recipientGroupRevision: reservation.command.groupRevision,
      commanderEntityId: reservation.commander.entityId,
      receiverEntityId,
      ...(sourceReceiver ? { sourceReceiver } : {}),
      startTick: tick,
      deadlineTick: tick + VOICE_ORDER_SAMPLE_TICKS - 1,
      status: 'speaking',
    });
    this.appendHistory(reservation.command.issuerFactionId, reservation.delivery);
    return true;
  }

  reservation(
    factionId: Identifier,
    commandId: Identifier,
  ):
    | {
        readonly command: Command & { order: DeliverableOrder };
        readonly commander: VoiceCommander;
        readonly commanderGroupRevision?: number;
        readonly delivery?: VoiceOrderDelivery;
      }
    | undefined {
    return this.reservations.get(reservationKey(factionId, commandId));
  }

  activeForFaction(factionId: Identifier): Identifier | undefined {
    return this.activeByFaction.get(factionId);
  }

  cancel(
    factionId: Identifier,
    commandId: Identifier,
    tick: Tick,
    reason: VoiceDeliveryCancellationReason,
  ): VoiceDeliveryEvent | undefined {
    const reservation = this.reservations.get(reservationKey(factionId, commandId));
    if (!reservation) return undefined;
    if (reservation.delivery)
      this.replaceHistory(
        reservation.command.issuerFactionId,
        finalDelivery(reservation.delivery, 'cancelled', tick),
      );
    this.release(reservation);
    return { factionId, commandId, status: 'cancelled', reason };
  }

  advance(
    tick: Tick,
    eligibility: (
      reservation: NonNullable<ReturnType<VoiceOrderDeliverySystem['reservation']>>,
    ) => VoiceDeliveryCancellationReason | undefined,
    intelligible: (delivery: VoiceOrderDelivery) => boolean,
  ): VoiceDeliveryEvent[] {
    const events: VoiceDeliveryEvent[] = [];
    for (const reservation of [...this.reservations.values()]) {
      const delivery = reservation.delivery;
      if (!delivery || delivery.startTick > tick) continue;
      const reason = eligibility(reservation);
      if (reason) {
        const event = this.cancel(
          reservation.command.issuerFactionId,
          delivery.commandId,
          tick,
          reason,
        );
        if (event) events.push(event);
        continue;
      }
      if (!intelligible(delivery)) reservation.intelligible = false;
      if (tick < delivery.deadlineTick) continue;
      const status = reservation.intelligible ? 'delivered' : 'failed';
      this.replaceHistory(
        reservation.command.issuerFactionId,
        finalDelivery(delivery, status, tick),
      );
      this.release(reservation);
      events.push({
        factionId: reservation.command.issuerFactionId,
        commandId: delivery.commandId,
        status,
        ...(status === 'failed' ? { reason: 'delivery-failed' as const } : {}),
      });
    }
    return events;
  }

  deliveries(factionId: Identifier): VoiceOrderDelivery[] {
    return (this.historyByFaction.get(factionId) ?? []).map((delivery) =>
      structuredClone(delivery),
    );
  }

  private appendHistory(factionId: Identifier, delivery: VoiceOrderDelivery): void {
    const history = this.historyByFaction.get(factionId) ?? [];
    history.push(delivery);
    if (history.length > 8) history.splice(0, history.length - 8);
    this.historyByFaction.set(factionId, history);
  }

  private replaceHistory(factionId: Identifier, delivery: VoiceOrderDelivery): void {
    const history = this.historyByFaction.get(factionId)!;
    const index = history.findIndex(({ commandId }) => commandId === delivery.commandId);
    history[index] = delivery;
  }

  private release(reservation: Reservation): void {
    this.reservations.delete(
      reservationKey(reservation.command.issuerFactionId, reservation.command.commandId),
    );
    if (
      this.activeByFaction.get(reservation.command.issuerFactionId) ===
      reservation.command.commandId
    )
      this.activeByFaction.delete(reservation.command.issuerFactionId);
  }
}
