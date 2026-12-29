import type {
  FactionObservation,
  GroundPointMeters,
  GroupOrder,
  LivingEntity,
  ObservedGroup,
  PositionMeters,
} from '../../contracts/src/index.js';
import {
  COURIER_TRANSFER_DISTANCE_METERS,
  COURIER_TRANSFER_HEIGHT_METERS,
} from './courierDelivery.js';
import { canFollowOrders } from './morale.js';
import {
  VOICE_ORDER_FACING_HALF_ANGLE_RADIANS,
  VOICE_ORDER_MAXIMUM_RANGE_METERS,
  VOICE_ORDER_SAMPLE_HEIGHT_METERS,
} from './orderDelivery.js';

export type CommandDeliveryPlan =
  | { kind: 'voice' }
  | { kind: 'courier' }
  | { kind: 'wait' }
  | { kind: 'staging' }
  | { kind: 'local'; group: ObservedGroup; order: GroupOrder };

const STAGE_OCCUPANCY_GRACE_TICKS = 120;

function isStageInProgress(group: ObservedGroup | undefined, tick: number): boolean {
  const movement = group?.movement;
  return (
    movement?.status === 'moving' ||
    (movement?.status === 'blocked' &&
      movement.reason === 'occupied' &&
      tick - movement.changedTick < STAGE_OCCUPANCY_GRACE_TICKS)
  );
}

export interface CommandDeliveryGeometry {
  blocksVision(from: PositionMeters, to: PositionMeters): boolean;
  canMove(from: PositionMeters, to: GroundPointMeters): boolean;
  elevationAt(point: GroundPointMeters): number;
}

function firstReceiver(
  observation: FactionObservation,
  group: ObservedGroup,
): LivingEntity | undefined {
  const memberIds = [...group.memberIds].sort();
  const leaderId = group.leaderEntityId;
  if (leaderId && memberIds.includes(leaderId)) {
    memberIds.splice(memberIds.indexOf(leaderId), 1);
    memberIds.unshift(leaderId);
  }
  for (const id of memberIds) {
    const member = observation.ownEntities.find(({ entityId }) => entityId === id);
    if (member && canFollowOrders(member)) return member;
  }
}

function raised(position: PositionMeters, height: number): PositionMeters {
  return { ...position, y: position.y + height };
}

function safeLocalMove(
  group: ObservedGroup,
  entity: LivingEntity,
  destination: GroundPointMeters,
  geometry: CommandDeliveryGeometry,
  tick: number,
): CommandDeliveryPlan | undefined {
  const current = group.activeOrder;
  if (
    current.kind === 'move' &&
    group.movement?.status !== 'arrived' &&
    Math.hypot(
      current.destinationMeters.x - destination.x,
      current.destinationMeters.z - destination.z,
    ) < 0.75
  )
    return isStageInProgress(group, tick) ? { kind: 'staging' } : undefined;
  if (!geometry.canMove(entity.positionMeters, destination)) return undefined;
  return { kind: 'local', group, order: { kind: 'move', destinationMeters: destination } };
}

function stageCommander(
  group: ObservedGroup,
  commander: LivingEntity,
  receiver: LivingEntity,
  range: number,
  geometry: CommandDeliveryGeometry,
  tick: number,
): CommandDeliveryPlan {
  const origin = commander.positionMeters;
  const target = receiver.positionMeters;
  const bearing = Math.atan2(origin.x - target.x, origin.z - target.z);
  const offset = range * 0.55;
  for (const angle of [0, Math.PI / 3, -Math.PI / 3]) {
    const destination = {
      x: target.x + Math.sin(bearing + angle) * offset,
      z: target.z + Math.cos(bearing + angle) * offset,
    };
    const pose = { ...destination, y: geometry.elevationAt(destination) };
    if (
      Number.isFinite(pose.y) &&
      !geometry.blocksVision(
        raised(pose, VOICE_ORDER_SAMPLE_HEIGHT_METERS),
        raised(target, VOICE_ORDER_SAMPLE_HEIGHT_METERS),
      )
    ) {
      const plan = safeLocalMove(group, commander, destination, geometry, tick);
      if (plan) return plan;
    }
  }
  return { kind: 'wait' };
}

/** Choose one delivery or staging step using only the owning faction's observation. */
export function planCommandDelivery(
  observation: FactionObservation,
  recipient: ObservedGroup,
  geometry: CommandDeliveryGeometry,
  activeStage?: { readonly groupId: string; readonly commandId: string },
): CommandDeliveryPlan {
  const association = observation.commander;
  if (
    !association ||
    recipient.groupId === association.groupId ||
    recipient.groupId === observation.courier?.groupId ||
    observation.orderDeliveries?.some(({ status }) => status === 'speaking') ||
    observation.courierDeliveries?.some(({ status }) => status === 'outbound')
  )
    return { kind: 'wait' };

  const commanderGroup = observation.ownGroups.find(
    ({ groupId }) => groupId === association.groupId,
  );
  const commander = observation.ownEntities.find(
    ({ entityId }) => entityId === association.entityId,
  );
  const receiver = firstReceiver(observation, recipient);
  if (!commanderGroup || !commander || !canFollowOrders(commander) || !receiver)
    return { kind: 'wait' };
  const stagingGroup =
    activeStage &&
    observation.ownGroups.find(
      (group) =>
        group.groupId === activeStage.groupId &&
        group.movement?.commandId === activeStage.commandId,
    );
  const staging = isStageInProgress(stagingGroup, observation.tick);

  const from = commander.positionMeters;
  const to = receiver.positionMeters;
  const rain = observation.environment?.forcing.rainMillimetersPerHour ?? 0;
  const range = VOICE_ORDER_MAXIMUM_RANGE_METERS * (1 - 0.25 * Math.min(1, rain / 35));
  let canSpeak = false;
  if (
    Math.hypot(to.x - from.x, to.z - from.z) <= range + 1e-9 &&
    !geometry.blocksVision(
      raised(from, VOICE_ORDER_SAMPLE_HEIGHT_METERS),
      raised(to, VOICE_ORDER_SAMPLE_HEIGHT_METERS),
    )
  ) {
    const bearing = (Math.atan2(to.x - from.x, to.z - from.z) + 2 * Math.PI) % (2 * Math.PI);
    const delta = bearing - commander.facingRadians;
    canSpeak =
      Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <=
      VOICE_ORDER_FACING_HALF_ANGLE_RADIANS;
    if (!canSpeak) {
      const current = commanderGroup.activeOrder;
      if (
        staging ||
        (current.kind === 'form' &&
          isStageInProgress(commanderGroup, observation.tick) &&
          Math.abs(current.formation.facingRadians - bearing) < 0.05)
      )
        return { kind: 'staging' };
      return {
        kind: 'local',
        group: commanderGroup,
        order: { kind: 'form', formation: { filesPerRank: 1, facingRadians: bearing } },
      };
    }
    const lastCall = [...(observation.orderDeliveries ?? [])]
      .reverse()
      .find(
        ({ recipientGroupId, recipientGroupRevision }) =>
          recipientGroupId === recipient.groupId && recipientGroupRevision === recipient.revision,
      );
    if (
      lastCall?.status !== 'failed' ||
      lastCall.finishedTick === undefined ||
      observation.tick - lastCall.finishedTick > 90
    )
      return { kind: 'voice' };
  }

  const courier = observation.courier;
  if (courier && observation.courierReturn?.status !== 'returning') {
    const runner = observation.ownEntities.find(({ entityId }) => entityId === courier.entityId);
    const runnerGroup = observation.ownGroups.find(({ groupId }) => groupId === courier.groupId);
    if (runner && runnerGroup && canFollowOrders(runner)) {
      const start = runner.positionMeters;
      if (
        Math.hypot(from.x - start.x, from.y - start.y, from.z - start.z) <=
          COURIER_TRANSFER_DISTANCE_METERS + 1e-9 &&
        !geometry.blocksVision(
          raised(from, COURIER_TRANSFER_HEIGHT_METERS),
          raised(start, COURIER_TRANSFER_HEIGHT_METERS),
        ) &&
        geometry.canMove(start, to)
      )
        return { kind: 'courier' };
      if (!canSpeak && staging) return { kind: 'staging' };
      if (
        !canSpeak &&
        Math.hypot(from.x - start.x, from.z - start.z) > COURIER_TRANSFER_DISTANCE_METERS
      ) {
        const plan = safeLocalMove(
          runnerGroup,
          runner,
          { x: from.x, z: from.z },
          geometry,
          observation.tick,
        );
        if (plan) return plan;
      }
    }
  }
  return canSpeak
    ? { kind: 'voice' }
    : staging
      ? { kind: 'staging' }
      : stageCommander(commanderGroup, commander, receiver, range, geometry, observation.tick);
}
