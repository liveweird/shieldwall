import { pathToFileURL } from 'node:url';
import type { FactionObservation, RangedEvent } from '../../packages/contracts/src/index.js';
import {
  FLANKING_APPROACHES,
  type FlankingApproach,
} from '../../packages/simulation/src/flankingScenario.js';
import { flankingOrders, runFlankingTrial } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';

function wall(observation: FactionObservation) {
  return observation.ownGroups.find(({ groupId }) => groupId === `${observation.factionId}-wall`);
}

function wallSnapshot(observation: FactionObservation) {
  const group = wall(observation);
  if (!group) return null;
  const members = observation.ownEntities.filter(({ entityId }) =>
    group.memberIds.includes(entityId),
  );
  const centroid = members.reduce(
    (point, { positionMeters }) => ({
      x: point.x + positionMeters.x / members.length,
      z: point.z + positionMeters.z / members.length,
    }),
    { x: 0, z: 0 },
  );
  return { centroid, order: group.activeOrder, movement: group.movement, cohesion: group.cohesion };
}

export function measureFlankingTrial(approach: FlankingApproach) {
  const openingEndTick = flankingOrders(approach)[1].tick;
  const rangedImpacts = new Map<string, Extract<RangedEvent, { kind: 'impact' }>>();
  const reedVisibleShooters = new Map<string, string>();
  const hillOpeningReleases = new Set<string>();
  const visibleWallIds = new Set<string>();
  const firstTickByMovementPhase = new Map<string, number>();
  const positions: {
    tick: number;
    reed: ReturnType<typeof wallSnapshot>;
    hill: ReturnType<typeof wallSnapshot>;
  }[] = [];
  let visibleWarriorTicks = 0;
  let peakVisible = 0;
  let openingArrivalTick: number | undefined;
  let restoredBearingTick: number | undefined;
  let firstMeleeContactTick: number | undefined;
  let firstReedStrikeTick: number | undefined;

  const trace = runFlankingTrial(approach, (reed, hill) => {
    const { tick } = reed;
    // Projectile and event aliases are local to each observer.
    for (const event of reed.rangedEvents ?? []) {
      if (event.kind === 'impact' && event.targetId?.startsWith('reed-wall-')) {
        rangedImpacts.set(event.eventId, event);
      }
      if (event.kind === 'release' && event.shooterId) {
        reedVisibleShooters.set(event.projectileId, event.shooterId);
      }
    }
    for (const event of hill.rangedEvents ?? []) {
      if (
        event.kind === 'release' &&
        event.tick <= openingEndTick &&
        event.shooterId?.startsWith('hill-reserve-')
      ) {
        hillOpeningReleases.add(event.eventId);
      }
    }
    const group = wall(reed);
    const movement = group?.movement;
    if (movement?.commandId === 'take-opening-approach' && movement.status === 'arrived') {
      openingArrivalTick ??= movement.changedTick;
    }
    if (
      restoredBearingTick === undefined &&
      movement?.commandId === 'restore-line-facing' &&
      movement.status === 'arrived' &&
      group?.formation
    ) {
      const bearing = group.formation.facingRadians;
      const members = reed.ownEntities.filter(({ entityId }) =>
        group.movementMemberIds?.includes(entityId),
      );
      if (members.length && members.every(({ facingRadians }) => facingRadians === bearing)) {
        restoredBearingTick = tick;
      }
    }
    const phase = movement?.phase;
    if (phase && !firstTickByMovementPhase.has(phase)) firstTickByMovementPhase.set(phase, tick);
    if (firstMeleeContactTick === undefined) {
      const touchesReedWall = [reed, hill]
        .flatMap(({ meleeEvents }) => meleeEvents ?? [])
        .filter(
          ({ result, attackerId, targetId }) =>
            (result === 'hit' || result === 'shield-block') &&
            (attackerId.startsWith('reed-wall-') || targetId.startsWith('reed-wall-')),
        );
      if (touchesReedWall.length) {
        firstMeleeContactTick = Math.min(...touchesReedWall.map((event) => event.tick));
      }
    }
    if (firstReedStrikeTick === undefined) {
      firstReedStrikeTick = reed.meleeEvents?.find(
        ({ attackerId, result }) =>
          attackerId.startsWith('reed-wall-') && (result === 'hit' || result === 'shield-block'),
      )?.tick;
    }
    if (tick >= 1 && tick <= openingEndTick) {
      const visible = hill.enemyContacts.filter(
        ({ entityId, visibility }) => visibility === 'visible' && entityId.startsWith('reed-wall-'),
      );
      for (const { entityId } of visible) visibleWallIds.add(entityId);
      visibleWarriorTicks += visible.length;
      peakVisible = Math.max(peakVisible, visible.length);
    }
    if (tick === openingEndTick || (tick % 60 === 0 && tick <= 900)) {
      positions.push({ tick, reed: wallSnapshot(reed), hill: wallSnapshot(hill) });
    }
  });
  const impacts = [...rangedImpacts.values()];
  const openingImpacts = impacts.filter(({ tick }) => tick <= openingEndTick);
  const openingBodyHits = openingImpacts.filter(({ result }) => result === 'body-hit');
  return {
    report: {
      approach,
      seed: trace.seed,
      openingEndTick,
      openingArrivalTick: openingArrivalTick ?? null,
      restoredBearingTick: restoredBearingTick ?? null,
      firstMeleeContactTick: firstMeleeContactTick ?? null,
      firstReedStrikeTick: firstReedStrikeTick ?? null,
      visibleWarriorTicks,
      uniqueVisibleWarriors: visibleWallIds.size,
      peakVisible,
      hillOpeningArrowsReleased: hillOpeningReleases.size,
      openingArrowBodyHits: openingBodyHits.length,
      openingBodyHitsFromKnownHillShooters: openingBodyHits.filter(({ projectileId }) =>
        reedVisibleShooters.get(projectileId)?.startsWith('hill-'),
      ).length,
      openingArrowShieldBlocks: openingImpacts.filter(({ result }) => result === 'shield-block')
        .length,
      battleArrowBodyHits: impacts.filter(({ result }) => result === 'body-hit').length,
      reedMovementPhases: Object.fromEntries(firstTickByMovementPhase),
      outcome: trace.finalObservations?.[0].battleOutcome,
      commands: trace.commands.filter(({ boundFactionId }) => boundFactionId === 'reed'),
      positions,
    },
    trace,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await initializeRapier();
  const reports = FLANKING_APPROACHES.map((approach) => measureFlankingTrial(approach).report);
  process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`);
}
