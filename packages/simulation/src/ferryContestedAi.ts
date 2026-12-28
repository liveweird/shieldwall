import type {
  Command,
  CommandOrder,
  CommandOutcome,
  FactionObservation,
  FerryLanding,
  FerryReplayState,
  GroundPointMeters,
  LivingEntity,
  ObservedGroup,
  PositionMeters,
} from '../../contracts/src/index.js';
import { AI_DECISION_INTERVAL_TICKS } from './aiRouteMemo.js';
import { ferryProfile, type FerryProfile } from './ferryProfiles.js';
import { ferryDeckPosition, ferryHullSweepOverlaps } from './ferryRescueGeometry.js';
import { canFollowOrders } from './morale.js';
import { riderLoadKilograms } from './mounts.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distanceSquared,
  expandForFormation,
  segmentEntersBounds,
  segmentsWithinDistance,
  type Segment,
} from './spatial.js';
import type { TerrainModel } from './terrain.js';

interface FerryOrderAttempt {
  readonly commandId: string;
  readonly kind: CommandOrder['kind'];
  readonly key?: string;
}

export interface FerryContestedAiState {
  readonly shuttleOrder?: FerryOrderAttempt;
  readonly reliefOrder?: FerryOrderAttempt;
  readonly landed?: boolean;
}

const CENTER_OFFSET = [{ x: 0, z: 0 }];

export function rescueDurationTicks(
  route: readonly PositionMeters[],
  profile: FerryProfile,
  tickHz: number,
): number {
  const travel = route
    .slice(1)
    .reduce(
      (ticks, point, index) =>
        ticks +
        Math.ceil(
          (Math.sqrt(distanceSquared(point, route[index])) * tickHz) / profile.speedMetersPerSecond,
        ),
      0,
    );
  return 2 * travel + 2 * profile.transferTicks + 1 + 3 * AI_DECISION_INTERVAL_TICKS;
}

function chooseBoardOrder(
  ferry: FerryReplayState,
  group: ObservedGroup,
  landing: FerryLanding,
  members: readonly LivingEntity[],
  profile: FerryProfile,
): CommandOrder | undefined {
  if (
    ferry.phase !== 'docked' ||
    ferry.manifest ||
    members.length !== group.memberIds.length ||
    members.length === 0 ||
    members.length > profile.capacityPassengers ||
    members.reduce((mass, member) => mass + riderLoadKilograms(member), 0) >
      profile.capacityMassKilograms ||
    group.movement?.status === 'moving' ||
    !members.every(canFollowOrders)
  )
    return undefined;
  const slots = landing.shoreSlotsMeters.slice(0, members.length);
  if (slots.length !== members.length) return undefined;
  if (
    members.every(
      (member, index) =>
        distanceSquared(member.positionMeters, slots[index]) <= profile.stagingDistanceMeters ** 2,
    )
  )
    return { kind: 'board-ferry', vesselId: ferry.vesselId };
  const destinationMeters = slots.reduce(
    (center, { x, z }) => ({ x: center.x + x / slots.length, z: center.z + z / slots.length }),
    { x: 0, z: 0 },
  );
  return { kind: 'move', destinationMeters };
}

function rescueRouteIsClear(
  observation: FactionObservation,
  route: readonly PositionMeters[],
  landing: FerryLanding,
  relief: FerryReplayState,
  passengerCount: number,
  profile: FerryProfile,
  terrain?: TerrainModel,
): boolean {
  const aboard = new Set(
    (observation.ferryContacts ?? []).flatMap(({ ownState }) =>
      [ownState?.manifest, ownState?.rescuedManifest].flatMap((manifest) =>
        manifest && manifest.phase !== 'boarding' ? manifest.memberIds : [],
      ),
    ),
  );
  const actors = [
    ...observation.ownEntities.filter(({ entityId }) => !aboard.has(entityId)),
    ...observation.enemyContacts.filter(({ visibility }) => visibility === 'visible'),
  ];
  const cargo = observation.ferryCargoContacts ?? [];
  const hullRadius = Math.hypot(profile.body.lengthMeters, profile.body.widthMeters) / 2;
  const isNear = (sweep: Segment, point: GroundPointMeters, radius: number) =>
    segmentsWithinDistance(sweep, { from: point, to: point }, radius);
  const clearSweep = (sweep: Segment, radius: number, hullSweep = false) =>
    (observation.obstacles ?? []).every(
      ({ boundsMeters }) =>
        !segmentEntersBounds(
          sweep,
          expandForFormation(boundsMeters, CENTER_OFFSET, radius + STATIC_SAFETY_METERS),
        ),
    ) &&
    actors.every(
      ({ positionMeters }) => !isNear(sweep, positionMeters, radius + CHARACTER_RADIUS_METERS),
    ) &&
    cargo.every(
      ({ ownState, visibility, positionMeters }) =>
        visibility !== 'visible' ||
        (hullSweep && ownState?.location.kind === 'aboard') ||
        !isNear(sweep, positionMeters, radius + profile.cargoFootprintMeters / 2),
    );
  if (
    route.slice(1).some((to, index) => {
      const from = route[index];
      const sweep = { from, to };
      return (
        !clearSweep(sweep, hullRadius, true) ||
        (terrain &&
          !terrain.waterSupportsVesselSweep(
            sweep,
            profile.body,
            relief.facingRadians,
            profile.minimumWaterDepthMeters,
          )) ||
        (observation.ferryContacts ?? []).some(
          (contact) =>
            contact.vesselId !== relief.vesselId &&
            contact.visibility === 'visible' &&
            ferryHullSweepOverlaps(
              from,
              to,
              relief.facingRadians,
              profile,
              contact.positionMeters,
              contact.facingRadians,
              ferryProfile(contact.profileId),
              STATIC_SAFETY_METERS,
            ),
        )
      );
    })
  )
    return false;
  const slots = landing.shoreSlotsMeters.slice(0, passengerCount);
  if (slots.length !== passengerCount) return false;
  const firstSlot = relief.manifest!.memberIds.length;
  return slots.every((to, index) =>
    clearSweep(
      {
        from: ferryDeckPosition(
          landing.berthPositionMeters,
          landing.facingRadians,
          profile,
          firstSlot + index,
        ),
        to,
      },
      CHARACTER_RADIUS_METERS,
    ),
  );
}

export function decideFerryContestedOrders(
  observation: FactionObservation,
  prior: FerryContestedAiState | undefined,
  feedback: readonly CommandOutcome[],
  terrain?: TerrainModel,
): { commands: Command[]; claimed: readonly string[]; state?: FerryContestedAiState } {
  const { ferryContested: assignment, ferryRescue: rescue } = observation;
  if (!assignment || !rescue) return { commands: [], claimed: [] };
  const crew = observation.ownGroups.find(({ groupId }) => groupId === assignment.shuttleGroupId);
  const operator = observation.ownGroups.find(
    ({ groupId }) => groupId === assignment.reliefGroupId,
  );
  const shuttle = observation.ferryContacts?.find(
    ({ vesselId }) => vesselId === rescue.disabledVesselId,
  )?.ownState;
  const relief = observation.ferryContacts?.find(
    ({ vesselId }) => vesselId === rescue.reliefVesselId,
  )?.ownState;
  const reliefLanding = observation.ferryLandings?.find(
    ({ landingId }) => landingId === rescue.reliefLandingId,
  );
  const commands: Command[] = [];
  const status = (attempt: FerryOrderAttempt | undefined) =>
    feedback.find(({ commandId }) => commandId === attempt?.commandId)?.status;
  const landed =
    prior?.landed ||
    (prior?.shuttleOrder?.kind === 'disembark-ferry' && status(prior.shuttleOrder) === 'executed');
  const claimed = landed
    ? [assignment.reliefGroupId]
    : [assignment.shuttleGroupId, assignment.reliefGroupId];
  const state: FerryContestedAiState = { ...prior, ...(landed ? { landed: true } : {}) };
  if (!shuttle || !relief || !reliefLanding || landed) return { commands, claimed, state };

  const orderedMembers = (group: ObservedGroup | undefined) =>
    (group?.memberIds ?? []).flatMap((id) =>
      observation.ownEntities.filter(({ entityId }) => entityId === id),
    );
  const crewMembers = orderedMembers(crew);
  const operatorMembers = orderedMembers(operator);
  const crewConscious = crewMembers.some(({ condition }) => !condition?.incapacitated);
  const operatorCanOperate = operatorMembers.some(canFollowOrders);
  const reliefProfile = ferryProfile(relief.profileId);
  const shuttleProfile = ferryProfile(shuttle.profileId);
  const crate = observation.ferryCargoContacts?.find(({ ownState }) => ownState)?.ownState;
  const sourceLanding = observation.ferryLandings?.find(
    ({ landingId }) => landingId === shuttle.landingId,
  );
  const corridor = observation.ferryCorridors?.find(
    ({ corridorId }) => corridorId === shuttle.corridorId,
  );
  const destination = observation.ferryLandings
    ?.filter(({ landingId }) => corridor?.landingIds.includes(landingId))
    .sort(
      (left, right) =>
        distanceSquared(left.berthPositionMeters, reliefLanding.berthPositionMeters) -
        distanceSquared(right.berthPositionMeters, reliefLanding.berthPositionMeters),
    )[0];
  const route = [
    reliefLanding.berthPositionMeters,
    ...(rescue.approachWaypointsMeters ?? []),
    rescue.reliefPositionMeters,
  ];
  const bothIdle =
    status(prior?.reliefOrder) !== 'accepted' && status(prior?.shuttleOrder) !== 'accepted';
  const wreckHeadingOffset = shuttle.facingRadians - rescue.facingRadians;
  const operatorAboard =
    operatorCanOperate &&
    relief.status === 'intact' &&
    relief.manifest?.groupId === operator?.groupId &&
    relief.manifest?.groupRevision === operator?.revision &&
    relief.manifest?.phase === 'aboard';
  const passengerCount = shuttle.manifest?.memberIds.length ?? 0;
  const reliefCargoMass =
    crate?.location.kind === 'aboard' && crate.location.vesselId === relief.vesselId
      ? crate.massKilograms
      : 0;
  const hasCapacity =
    !!relief.manifest &&
    passengerCount > 0 &&
    relief.manifest.memberIds.length + passengerCount <= reliefProfile.capacityPassengers &&
    [...crewMembers, ...operatorMembers].reduce(
      (mass, member) => mass + riderLoadKilograms(member),
      reliefCargoMass,
    ) <= reliefProfile.capacityMassKilograms;
  let shuttleOrder: CommandOrder | undefined;
  let reliefOrder: CommandOrder | undefined;
  if (crew && crewConscious) {
    if (relief.rescuedManifest?.groupId === crew.groupId && relief.phase === 'docked')
      shuttleOrder = { kind: 'disembark-ferry', vesselId: relief.vesselId };
    else if (shuttle.status === 'disabled') {
      if (
        relief.phase === 'alongside' &&
        !relief.rescuedManifest &&
        operatorAboard &&
        hasCapacity &&
        bothIdle
      )
        shuttleOrder = {
          kind: 'transfer-ferry-rescue',
          vesselId: shuttle.vesselId,
          reliefVesselId: relief.vesselId,
        };
    } else if (shuttle.phase === 'docked' && sourceLanding && destination && crate) {
      if (
        shuttle.manifest?.phase === 'aboard' &&
        crate.location.kind === 'aboard' &&
        crate.location.vesselId === shuttle.vesselId
      ) {
        shuttleOrder =
          sourceLanding.landingId === destination.landingId
            ? { kind: 'disembark-ferry', vesselId: shuttle.vesselId }
            : { kind: 'cross-ferry', vesselId: shuttle.vesselId, landingId: destination.landingId };
      } else if (
        shuttle.manifest?.phase === 'aboard' &&
        crate.location.kind === 'shore' &&
        crate.location.landingId === sourceLanding.landingId
      ) {
        shuttleOrder = {
          kind: 'load-ferry-cargo',
          vesselId: shuttle.vesselId,
          cargoId: crate.cargoId,
        };
      } else if (crate.location.kind === 'shore') {
        shuttleOrder = chooseBoardOrder(shuttle, crew, sourceLanding, crewMembers, shuttleProfile);
      }
    }
  }
  if (operator && operatorCanOperate) {
    if (operatorAboard && bothIdle) {
      if (relief.phase === 'alongside' && relief.rescuedManifest)
        reliefOrder = { kind: 'return-ferry-rescue', vesselId: relief.vesselId };
      else if (
        relief.phase === 'docked' &&
        relief.landingId === reliefLanding.landingId &&
        !relief.rescuedManifest &&
        shuttle.status === 'disabled' &&
        crewConscious &&
        shuttle.manifest?.groupId === crew?.groupId &&
        shuttle.manifest?.groupRevision === crew?.revision &&
        shuttle.manifest?.phase === 'aboard' &&
        hasCapacity &&
        observation.battleOutcome?.status === 'ongoing' &&
        observation.battleOutcome.timeLimitTick - observation.tick >=
          rescueDurationTicks(route, reliefProfile, observation.tickHz) &&
        distanceSquared(shuttle.positionMeters, rescue.stationMeters) <= 0.1 ** 2 + 1e-9 &&
        Math.abs(Math.atan2(Math.sin(wreckHeadingOffset), Math.cos(wreckHeadingOffset))) <= 1e-9 &&
        rescueRouteIsClear(
          observation,
          route,
          reliefLanding,
          relief,
          passengerCount,
          reliefProfile,
          terrain,
        )
      )
        reliefOrder = { kind: 'approach-ferry-rescue', vesselId: relief.vesselId };
    } else if (relief.phase === 'docked' && !relief.manifest) {
      reliefOrder = chooseBoardOrder(
        relief,
        operator,
        reliefLanding,
        operatorMembers,
        reliefProfile,
      );
    }
  }

  function submit(
    group: ObservedGroup | undefined,
    order: CommandOrder | undefined,
    previous: FerryOrderAttempt | undefined,
  ): FerryOrderAttempt | undefined {
    const outcome = status(previous);
    if (!group || outcome === 'accepted') return previous;
    if (!order) {
      return previous && (outcome === 'rejected' || outcome === 'cancelled')
        ? { commandId: previous.commandId, kind: previous.kind }
        : previous;
    }
    const key = JSON.stringify([group.revision, order]);
    if (previous?.key === key) return previous;
    const commandId = `ai-ferry-${observation.tick}-${commands.length}`;
    commands.push({
      schemaVersion: 1,
      commandId,
      battleId: observation.battleId,
      issuerFactionId: observation.factionId,
      groupId: group.groupId,
      groupRevision: group.revision,
      order,
    });
    return { commandId, key, kind: order.kind };
  }
  return {
    commands,
    claimed,
    state: {
      ...state,
      shuttleOrder: submit(crew, shuttleOrder, prior?.shuttleOrder),
      reliefOrder: submit(operator, reliefOrder, prior?.reliefOrder),
    },
  };
}
