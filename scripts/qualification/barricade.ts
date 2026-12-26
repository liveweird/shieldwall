import { isDeepStrictEqual } from 'node:util';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import type {
  FactionObservation,
  GroundPointMeters,
  ReplayTrace,
} from '../../packages/contracts/src/index.js';
import {
  BARRICADE_DESTINATION,
  BARRICADE_LAYOUTS,
  BARRICADE_OBSTACLE,
  type BarricadeLayout,
  createBarricadeScenario,
} from '../../packages/simulation/src/barricadeScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const MOVEMENT_LIMIT_TICKS = 1_500;
const LIVE_LIMIT_TICKS = 1_200;
const CROSSING_PROBE_MARGIN_METERS = 0.5;

export const BARRICADE_QUALIFICATION_SEEDS = [130_207, 130_208] as const;

interface PositionSample {
  readonly tick: number;
  readonly x: number;
  readonly z: number;
}

function centroid(observation: FactionObservation, groupId: string): GroundPointMeters {
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!group) throw new Error(`Missing observed group ${groupId}.`);
  const members = observation.ownEntities.filter(({ entityId }) =>
    group.memberIds.includes(entityId),
  );
  if (members.length === 0) throw new Error(`Observed group ${groupId} has no members.`);
  return members.reduce(
    (center, { positionMeters }) => ({
      x: center.x + positionMeters.x / members.length,
      z: center.z + positionMeters.z / members.length,
    }),
    { x: 0, z: 0 },
  );
}

function sideClearance(observation: FactionObservation, groupId: string): number | undefined {
  const { minX, maxX, minZ, maxZ } = BARRICADE_OBSTACLE.boundsMeters;
  const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!group) return undefined;
  const alongside = observation.ownEntities.filter(
    ({ entityId, positionMeters }) =>
      group.memberIds.includes(entityId) &&
      positionMeters.z >= minZ - CROSSING_PROBE_MARGIN_METERS &&
      positionMeters.z <= maxZ + CROSSING_PROBE_MARGIN_METERS,
  );
  if (alongside.length === 0) return undefined;
  return Math.min(
    ...alongside.map(({ positionMeters }) =>
      Math.max(minX - positionMeters.x, positionMeters.x - maxX),
    ),
  );
}

function distance(from: GroundPointMeters, to: GroundPointMeters): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function verifyExactReplay(trace: ReplayTrace): void {
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    if (!isDeepStrictEqual(replay.exportTrace(), trace)) {
      throw new Error(`${trace.battleId} replay diverged after validation.`);
    }
  } finally {
    replay.dispose();
  }
}

function runMovementTrial(layout: BarricadeLayout, seed?: number) {
  const source = createBarricadeScenario(layout, seed);
  const scenario = {
    ...source,
    skirmish: { ...source.skirmish!, aiFactionIds: [] },
  };
  const battleId = `barricade-movement-${layout}-${scenario.seed}`;
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const positions: PositionSample[] = [];
  let arrivalTick: number | undefined;
  let crossingTick: number | undefined;
  let crossingX: number | undefined;
  let minimumSideClearanceMeters: number | undefined;
  let maximumLateralDeviationMeters = 0;
  const opening = session.observe('reed');
  const start = centroid(opening, 'reed-wall');
  try {
    const outcome = session.submit('reed', {
      schemaVersion: 1,
      battleId,
      commandId: 'cross-barricade',
      issuerFactionId: 'reed',
      groupId: 'reed-wall',
      groupRevision: 1,
      order: { kind: 'move', destinationMeters: BARRICADE_DESTINATION },
    });
    if (outcome.status !== 'accepted') {
      throw new Error(`${battleId} rejected the authored movement command (${outcome.status}).`);
    }
    while (session.tick < MOVEMENT_LIMIT_TICKS && arrivalTick === undefined) {
      const observation = session.observe('reed');
      const center = centroid(observation, 'reed-wall');
      const group = observation.ownGroups.find(({ groupId }) => groupId === 'reed-wall')!;
      maximumLateralDeviationMeters = Math.max(maximumLateralDeviationMeters, Math.abs(center.x));
      const clearance = sideClearance(observation, group.groupId);
      if (clearance !== undefined) {
        minimumSideClearanceMeters = Math.min(
          minimumSideClearanceMeters ?? Number.POSITIVE_INFINITY,
          clearance,
        );
      }
      if (crossingTick === undefined && center.z <= 0) {
        crossingTick = observation.tick;
        crossingX = center.x;
      }
      if (group.movement?.commandId === 'cross-barricade' && group.movement.status === 'arrived') {
        arrivalTick = group.movement.changedTick;
      }
      if (observation.tick % 60 === 0 || crossingTick === observation.tick) {
        positions.push({ tick: observation.tick, ...center });
      }
      if (arrivalTick === undefined) session.advanceTicks(1, true);
    }
    if (arrivalTick === undefined) {
      throw new Error(`${battleId} did not arrive by tick ${MOVEMENT_LIMIT_TICKS}.`);
    }
    const finalCentroid = centroid(session.observe('reed'), 'reed-wall');
    const trace = session.exportTrace();
    verifyExactReplay(trace);
    return {
      trace,
      opening,
      report: {
        commandStatus: outcome.status,
        arrivalTick,
        crossingTick: crossingTick ?? null,
        crossingX: crossingX ?? null,
        minimumSideClearanceMeters: minimumSideClearanceMeters ?? null,
        maximumLateralDeviationMeters,
        displacementMeters: distance(start, finalCentroid),
        finalCentroid,
        positions,
        replay: 'exact' as const,
      },
    };
  } finally {
    session.dispose();
  }
}

function runLiveTrial(layout: BarricadeLayout, seed?: number) {
  const scenario = createBarricadeScenario(layout, seed);
  const battleId = `barricade-live-${layout}-${scenario.seed}`;
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const positions: PositionSample[] = [];
  const opening = session.observe('hill');
  const start = centroid(opening, 'hill-wall');
  let firstMovementTick: number | undefined;
  let crossingTick: number | undefined;
  let crossingX: number | undefined;
  let minimumSideClearanceMeters: number | undefined;
  try {
    while (session.tick < LIVE_LIMIT_TICKS && !session.battleFinished) {
      const observation = session.observe('hill');
      const center = centroid(observation, 'hill-wall');
      if (firstMovementTick === undefined && distance(start, center) >= 0.05) {
        firstMovementTick = observation.tick;
      }
      const clearance = sideClearance(observation, 'hill-wall');
      if (clearance !== undefined) {
        minimumSideClearanceMeters = Math.min(
          minimumSideClearanceMeters ?? Number.POSITIVE_INFINITY,
          clearance,
        );
      }
      if (crossingTick === undefined && center.z >= 0) {
        crossingTick = observation.tick;
        crossingX = center.x;
      }
      if (observation.tick % 60 === 0 || crossingTick === observation.tick) {
        positions.push({ tick: observation.tick, ...center });
      }
      session.advanceTicks(1, true);
    }
    const finalCentroid = centroid(session.observe('hill'), 'hill-wall');
    const trace = session.exportTrace();
    const firstMoveCommand =
      trace.commands.find(
        ({ origin, boundFactionId, command }) =>
          origin === 'ai' &&
          boundFactionId === 'hill' &&
          command.groupId === 'hill-wall' &&
          command.order.kind === 'move',
      ) ?? null;
    const firstMoveDecision =
      trace.aiDecisions?.find(
        ({ factionId, groupId, action, commandId }) =>
          factionId === 'hill' &&
          groupId === 'hill-wall' &&
          action === 'advance' &&
          commandId === firstMoveCommand?.command.commandId,
      ) ?? null;
    verifyExactReplay(trace);
    return {
      trace,
      opening,
      report: {
        openingVisibleEnemies: opening.enemyContacts.filter(
          ({ visibility }) => visibility === 'visible',
        ).length,
        firstMoveDecision,
        firstMoveCommand,
        firstMovementTick: firstMovementTick ?? null,
        crossingTick: crossingTick ?? null,
        crossingX: crossingX ?? null,
        minimumSideClearanceMeters: minimumSideClearanceMeters ?? null,
        displacementMeters: distance(start, finalCentroid),
        finalCentroid,
        positions,
        replay: 'exact' as const,
      },
    };
  } finally {
    session.dispose();
  }
}

/** Runs matched player movement and an unchanged live-CPU opening for one authored layout. */
export function measureBarricadeTrial(layout: BarricadeLayout = 'barricaded', seed?: number) {
  const movement = runMovementTrial(layout, seed);
  const live = runLiveTrial(layout, seed);
  const scenario = movement.trace.initialScenario;
  const reedOpening = movement.opening;
  const hillOpening = live.opening;
  return {
    report: {
      scenario: scenario.scenarioId,
      layout,
      seed: scenario.seed,
      geometry: {
        barrierBoundsMeters: structuredClone(BARRICADE_OBSTACLE.boundsMeters),
        barrierHeightMeters: BARRICADE_OBSTACLE.heightMeters,
        reedStart: centroid(reedOpening, 'reed-wall'),
        hillStart: centroid(hillOpening, 'hill-wall'),
        reedDestination: BARRICADE_DESTINATION,
      },
      openingSight: {
        reedVisibleEnemies: reedOpening.enemyContacts.filter(
          ({ visibility }) => visibility === 'visible',
        ).length,
        hillVisibleEnemies: hillOpening.enemyContacts.filter(
          ({ visibility }) => visibility === 'visible',
        ).length,
      },
      movement: movement.report,
      live: live.report,
    },
    movementTrace: movement.trace,
    liveTrace: live.trace,
  };
}

export type BarricadeTrialResult = ReturnType<typeof measureBarricadeTrial>;
export type BarricadeTrialReport = BarricadeTrialResult['report'];

function parseLayout(value: string | undefined): BarricadeLayout | undefined {
  if (value === undefined) return undefined;
  if ((BARRICADE_LAYOUTS as readonly string[]).includes(value)) return value as BarricadeLayout;
  throw new RangeError(`Unknown layout ${value}. Choose ${BARRICADE_LAYOUTS.join(' or ')}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      report: { type: 'boolean', default: false },
      layout: { type: 'string' },
      trace: { type: 'string' },
      seed: { type: 'string' },
    },
    strict: true,
  });

  if (values.report && values.trace !== undefined) {
    throw new RangeError('Choose either --report or --trace.');
  }
  const selectedLayout = parseLayout(values.layout);
  if (values.trace !== undefined && selectedLayout === undefined) {
    throw new RangeError('--trace requires --layout open or --layout barricaded.');
  }
  if (values.trace !== undefined && values.trace !== 'movement' && values.trace !== 'live') {
    throw new RangeError('--trace must be movement or live.');
  }
  const seed = values.seed === undefined ? undefined : Number(values.seed);
  if (seed !== undefined && !Number.isSafeInteger(seed)) {
    throw new RangeError('--seed must be a safe integer.');
  }

  await initializeRapier();
  const layouts = selectedLayout ? [selectedLayout] : [...BARRICADE_LAYOUTS];
  const seeds =
    seed === undefined && values.trace === undefined ? [...BARRICADE_QUALIFICATION_SEEDS] : [seed];
  const results = seeds.flatMap((selectedSeed) =>
    layouts.map((layout) => measureBarricadeTrial(layout, selectedSeed)),
  );
  if (values.trace !== undefined) {
    const result = results[0];
    process.stdout.write(
      `${JSON.stringify(values.trace === 'movement' ? result.movementTrace : result.liveTrace)}\n`,
    );
  } else {
    process.stdout.write(
      `${JSON.stringify(
        results.map(({ report }) => report),
        null,
        2,
      )}\n`,
    );
  }
}
