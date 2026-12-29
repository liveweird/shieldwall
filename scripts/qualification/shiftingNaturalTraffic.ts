import { performance } from 'node:perf_hooks';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import { naturalTrafficRun } from './shiftingNaturalTrafficFixture.js';

await initializeRapier();
for (const workload of ['dense', 'double'] as const) {
  if (process.argv[2] && process.argv[2] !== workload) continue;
  const current = process.argv[3] !== 'v5';
  const run = naturalTrafficRun(workload, current);
  const scenario = run.scenario;
  const terrainModel = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const session = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
  try {
    const internal = session as unknown as {
      physicalLayout: { gates: NarrowGate[] };
      trafficReservations: {
        winner: { groupId: string };
        loser: { groupId: string };
        claimedGateKeys?: Set<string>;
      }[];
    };
    const gates = internal.physicalLayout.gates.filter(({ passage }) => passage);
    const entered: Array<Record<string, number>> = gates.map(() => ({}));
    const peak = gates.map(() => 0);
    const tickTimes: number[] = [];
    let minimumSpacing = Infinity;
    let activePeak = 0;
    let last = session.observe('reed');
    const fixedPositions = new Map(
      last.ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    let checkedActorSweeps = 0;
    let sharedOpposingTicks = 0;
    const reservations = new Set<string>();
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      for (const { command, boundFactionId } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      )) {
        const outcome = session.submit(boundFactionId, command);
        if (outcome.status !== 'accepted') throw Error(JSON.stringify(outcome));
      }
      const start = performance.now();
      session.advanceTicks(1);
      tickTimes.push(performance.now() - start);
      last = session.observe('reed');
      for (const { entityId, positionMeters: to } of last.ownEntities) {
        const from = fixedPositions.get(entityId)!;
        if (from.x === to.x && from.z === to.z) continue;
        if (
          Math.hypot(to.x - from.x, to.z - from.z) > 0.2 ||
          !terrainModel.inspectSweep({ from, to }, INFANTRY_TRAVERSAL_PROFILE).traversable
        )
          throw Error(`Invalid sweep for ${entityId} at tick ${last.tick}.`);
        fixedPositions.set(entityId, to);
        checkedActorSweeps += 1;
      }
      activePeak = Math.max(
        activePeak,
        last.ownGroups.filter(({ movement }) => movement?.status === 'moving').length,
      );
      for (const r of internal.trafficReservations)
        reservations.add(
          JSON.stringify([r.winner.groupId, r.loser.groupId, r.claimedGateKeys?.size]),
        );
      for (const [i, gate] of gates.entries()) {
        const inside = last.ownGroups.filter(({ memberIds }) =>
          last.ownEntities.some(
            ({ entityId, positionMeters }) =>
              memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
          ),
        );
        peak[i] = Math.max(peak[i], inside.length);
        const directions = new Set(
          inside.map(({ activeOrder, memberIds }) => {
            if (activeOrder.kind !== 'move') return 0;
            const member = last.ownEntities.find(({ entityId }) => memberIds.includes(entityId))!;
            return Math.sign(activeOrder.destinationMeters.z - member.positionMeters.z);
          }),
        );
        if (directions.has(-1) && directions.has(1)) sharedOpposingTicks += 1;
        for (const { groupId } of inside) entered[i][groupId] ??= last.tick;
      }
      if (workload === 'double' || tick % 10 === 0)
        for (const [i, left] of last.ownEntities.entries()) {
          for (const right of last.ownEntities.slice(i + 1))
            minimumSpacing = Math.min(
              minimumSpacing,
              Math.hypot(
                left.positionMeters.x - right.positionMeters.x,
                left.positionMeters.z - right.positionMeters.z,
              ),
            );
        }
      if (tick > 10 && last.ownGroups.every(({ movement }) => movement?.status === 'arrived'))
        break;
    }
    tickTimes.sort((a, b) => a - b);
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      if (JSON.stringify(replay.exportTrace()) !== JSON.stringify(trace))
        throw Error(`Replay drift in ${scenario.scenarioId}.`);
    } finally {
      replay.dispose();
    }
    const arrived = last.ownGroups.filter(({ movement }) => movement?.status === 'arrived').length;
    const occupancyQualified =
      workload === 'dense'
        ? scenario.entities.length === 200 && activePeak >= 12 && peak[0] === 2
        : current
          ? peak.every((count) => count === 1) && last.tick < 2_500
          : peak.every((count) => count === 2) && last.tick >= 2_500;
    if (
      !occupancyQualified ||
      gates.length !== (workload === 'dense' ? 1 : 2) ||
      minimumSpacing < 2 * CHARACTER_RADIUS_METERS - 1e-8 ||
      (current && (arrived !== last.ownGroups.length || sharedOpposingTicks > 0))
    )
      throw Error(
        JSON.stringify({
          scenario: scenario.scenarioId,
          arrived,
          sharedOpposingTicks,
          minimumSpacing,
          gates: gates.length,
          peak,
          tick: last.tick,
        }),
      );
    console.log(
      JSON.stringify({
        workload,
        ruleset: scenario.rulesetId,
        ticks: last.tick,
        actors: scenario.entities.length,
        gates: gates.map(({ bounds }) => bounds),
        peak,
        entered,
        reservations: [...reservations],
        arrived,
        sharedOpposingTicks,
        checkedActorSweeps,
        exactReplay: true,
        activePeak,
        minimumSpacing,
        p95: tickTimes[Math.ceil(tickTimes.length * 0.95) - 1],
        final: last.ownGroups.map(({ groupId, movement }) => [
          groupId,
          movement?.status,
          movement?.reason,
          movement?.changedTick,
        ]),
      }),
    );
  } finally {
    session.dispose();
  }
}
