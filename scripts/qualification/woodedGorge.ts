import { deepStrictEqual, ok } from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type {
  GroupDefinition,
  FactionObservation,
  HeadlessRun,
} from '../../packages/contracts/src/index.js';
import { woodedGorgeRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import {
  GORGE_APPROACHES,
  GORGE_ROUTE_DESTINATIONS,
  GORGE_ROUTE_GROUP,
  type GorgeApproach,
} from '../../packages/simulation/src/woodedGorgeScenario.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

function denseRun(): HeadlessRun {
  const run = woodedGorgeRun('floor');
  const template = run.scenario.entities.find(({ entityId }) => entityId === 'reed-wall-1')!;
  const move = run.commands![0];
  const model = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
  for (const [file, x] of [-23.5, -19.8, -16, 11, 15, 24].entries()) {
    for (const [line, z] of [-22, -17, 0, 20].entries()) {
      const groupId = `reed-wing-${file + 1}-${line + 1}`;
      const memberIds = Array.from({ length: 8 }, (_, index) => {
        const entityId = `${groupId}-${index + 1}`;
        const point = { x: x + ((index % 4) - 1.5) * 0.85, z: z - Math.floor(index / 4) * 0.92 };
        run.scenario.entities.push({
          ...template,
          entityId,
          positionMeters: { ...point, y: model.sample(point)!.heightMeters },
        });
        return entityId;
      });
      const group: GroupDefinition = {
        groupId,
        factionId: 'reed',
        memberIds,
        initialOrder: { kind: 'hold' },
        initialFormation: { filesPerRank: 4, facingRadians: 0 },
        initialFormationSpacing: 'authored',
      };
      run.scenario.groups.push(group);
      run.commands!.push({
        ...move,
        command: {
          ...move.command,
          commandId: `march-${groupId}`,
          groupId,
          order: { kind: 'move', destinationMeters: { x, z: z + 2.4 } },
        },
      });
    }
  }
  run.scenario.scenarioId = 'wooded-gorge-dense';
  return run;
}

type Workload = GorgeApproach | 'defense' | 'dense';

function exercise(workload: Workload) {
  const run = workload === 'dense' ? denseRun() : woodedGorgeRun(workload);
  const { scenario } = run;
  const session = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
  try {
    let own = session.observe('reed');
    const hill = session.observe('hill');
    const variant = workload === 'dense' ? 'floor' : workload;
    const destination = GORGE_ROUTE_DESTINATIONS[variant === 'defense' ? 'floor' : variant];
    const preview = calculateRoutePreview(own, GORGE_ROUTE_GROUP, destination);
    ok(preview?.kind !== 'unreachable' && preview?.points.length, `${workload} route unavailable`);
    const formationPhases = new Set<string>();
    const contacts = new Set<string>();
    const exposed = new Set<string>();
    const releaseEvents = new Set<string>();
    const arrivalTicks = new Map<string, number>();
    const navigation = new TerrainNavigation(
      new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!),
      scenario.obstacles ?? [],
    );
    let highestWallGround = 0;
    let minimumSpacing = Infinity;
    let movingSweeps = 0;
    let wallTravelMeters = 0;
    let peakMovingGroups = 0;
    const tickTimes: number[] = [];
    const commands = [...run.commands!];
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      while (commands[0]?.receivedTick === tick) {
        const { boundFactionId, command } = commands.shift()!;
        const outcome = session.submit(boundFactionId, command);
        ok(outcome.status === 'accepted', JSON.stringify(outcome));
      }
      const start = performance.now();
      session.advanceTicks(1);
      tickTimes.push(performance.now() - start);
      const before = new Map(
        own.ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
      );
      own = session.observe('reed');
      for (const { entityId, visibility } of own.enemyContacts) {
        if (visibility === 'visible') contacts.add(entityId);
      }
      for (const { entityId, visibility } of session.observe('hill').enemyContacts) {
        if (visibility === 'visible') exposed.add(entityId);
      }
      for (const { kind, eventId } of own.rangedEvents ?? []) {
        if (kind === 'release') releaseEvents.add(eventId);
      }
      const wall = own.ownGroups.find(({ groupId }) => groupId === GORGE_ROUTE_GROUP);
      if (wall?.movement?.phase) formationPhases.add(wall.movement.phase);
      for (const { groupId, movement } of own.ownGroups) {
        if (movement?.status === 'arrived' && !arrivalTicks.has(groupId))
          arrivalTicks.set(groupId, own.tick);
      }
      peakMovingGroups = Math.max(
        peakMovingGroups,
        own.ownGroups.filter(({ movement }) => movement?.status === 'moving').length,
      );
      for (const [index, left] of own.ownEntities.entries()) {
        const from = before.get(left.entityId)!;
        const to = left.positionMeters;
        const step = Math.hypot(to.x - from.x, to.z - from.z);
        if (wall?.memberIds.includes(left.entityId)) {
          highestWallGround = Math.max(highestWallGround, to.y);
          wallTravelMeters += step / 6;
        }
        if (workload !== 'defense') {
          if (step > 0) {
            movingSweeps += 1;
            ok(
              step < 0.2 && navigation.sweepIsClear({ from, to }),
              `${workload} invalid sweep by ${left.entityId} on tick ${own.tick}`,
            );
          }
          for (let right = index + 1; right < own.ownEntities.length; right += 1) {
            const point = own.ownEntities[right].positionMeters;
            minimumSpacing = Math.min(minimumSpacing, Math.hypot(point.x - to.x, point.z - to.z));
          }
        }
      }
      if (
        session.battleFinished ||
        (workload !== 'defense' && arrivalTicks.size === own.ownGroups.length)
      )
        break;
    }
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      deepStrictEqual(replay.exportTrace(), trace);
    } finally {
      replay.dispose();
    }
    if (workload === 'defense') {
      ok(session.battleFinished && releaseEvents.size > 0);
      ok(
        trace.commands.some(
          ({ origin, boundFactionId }) => origin === 'ai' && boundFactionId === 'hill',
        ),
      );
      ok(hill.enemyContacts.length < 8 && contacts.size > hill.enemyContacts.length);
    } else {
      ok(
        arrivalTicks.size === own.ownGroups.length &&
          minimumSpacing >= 2 * CHARACTER_RADIUS_METERS - 1e-8,
      );
      const wall = own.ownGroups.find(({ groupId }) => groupId === GORGE_ROUTE_GROUP)!;
      ok(wall.memberIds.length === 6 && wall.formation?.filesPerRank === 6);
      if (variant === 'floor') {
        deepStrictEqual([...formationPhases], ['compressing', 'traversing', 'reforming']);
        deepStrictEqual(preview.kind, 'single-file');
      } else {
        deepStrictEqual([...formationPhases], []);
        deepStrictEqual(preview.kind, 'formation');
      }
      if (workload === 'dense') ok(scenario.entities.length === 200 && peakMovingGroups >= 20);
    }
    tickTimes.sort((a, b) => a - b);
    return {
      workload,
      actors: scenario.entities.length,
      tick: own.tick,
      route: preview.kind,
      dryEquivalentMeters: preview.terrainCostMeters,
      arrivalTick: arrivalTicks.get(GORGE_ROUTE_GROUP),
      wallTravelMeters,
      highestWallGround,
      formationPhases: [...formationPhases],
      visibleOpponents: contacts.size,
      wallMembersExposed: [...exposed].filter((entityId) => entityId.startsWith('reed-wall-'))
        .length,
      rangedReleases: releaseEvents.size,
      aiCommands: trace.commands.filter(({ origin }) => origin === 'ai').length,
      outcome: own.battleOutcome,
      movingSweeps,
      minimumSpacing: Number.isFinite(minimumSpacing) ? minimumSpacing : undefined,
      peakMovingGroups,
      arrivedGroups: arrivalTicks.size,
      tickP95Ms: tickTimes[Math.floor(tickTimes.length * 0.95)],
      exactReplay: true,
    };
  } finally {
    session.dispose();
  }
}

function hiddenWallOpening(shiftMeters: number) {
  const { battleId, scenario } = woodedGorgeRun('defense');
  for (const entity of scenario.entities) {
    if (entity.entityId.startsWith('reed-wall-')) entity.positionMeters.z += shiftMeters;
  }
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    const views: FactionObservation[] = [];
    for (let tick = 0; tick < 30; tick += 1) {
      const view = session.observe('hill');
      ok(view.enemyContacts.every(({ entityId }) => !entityId.startsWith('reed-wall-')));
      views.push(view);
      session.advanceTicks(1);
    }
    const trace = session.exportTrace();
    ok(trace.commands.some(({ origin }) => origin === 'ai'));
    return { views, commands: trace.commands, decisions: trace.aiDecisions };
  } finally {
    session.dispose();
  }
}

await initializeRapier();
const selected = process.argv[2];
const results = ([...GORGE_APPROACHES, 'defense', 'dense'] as const)
  .filter((workload) => !selected || selected === workload)
  .map((workload) => {
    const result = exercise(workload);
    console.log(JSON.stringify(result));
    return result;
  });
if (!selected || selected === 'defense') {
  deepStrictEqual(hiddenWallOpening(0), hiddenWallOpening(1));
  console.log(
    JSON.stringify({ workload: 'hidden-wall', pairedTicks: 30, identicalObservationsAndCpu: true }),
  );
}
if (!selected) {
  const floor = results.find(({ workload }) => workload === 'floor')!;
  const ridge = results.find(({ workload }) => workload === 'ridge')!;
  ok(floor.wallTravelMeters < ridge.wallTravelMeters);
  ok(
    floor.arrivalTick! < ridge.arrivalTick! &&
      floor.highestWallGround + 3 < ridge.highestWallGround,
  );
  ok(floor.wallMembersExposed < ridge.wallMembersExposed);
}
