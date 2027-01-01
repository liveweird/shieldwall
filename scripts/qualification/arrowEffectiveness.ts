import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type {
  CommandOrder,
  FactionObservation,
  RangedEvent,
  ReplayTrace,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { createCombinedSkirmishScenario } from '../../packages/simulation/src/combinedSkirmishScenario.js';
import {
  createRangedScenario,
  createRangedSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import type { RangedDiagnosticEvent } from '../../packages/simulation/src/ranged.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

type Release = Extract<RangedEvent, { kind: 'release' }>;
type Impact = Extract<RangedEvent, { kind: 'impact' }>;
type ShieldBearing = 'front' | 'back';

function impactCounts(): Record<Impact['result'], number> {
  return {
    'body-hit': 0,
    'shield-block': 0,
    'terrain-hit': 0,
    'corpse-hit': 0,
    'ground-hit': 0,
    'out-of-bounds': 0,
    expired: 0,
  };
}

interface ObservedVolley {
  readonly releases: Map<string, Release>;
  readonly impacts: Map<string, Impact>;
  readonly draws: Set<string>;
  readonly firstArrowWound: Map<string, number>;
  readonly incapacitated: Map<string, number>;
}

function observeTick(volley: ObservedVolley, observation: FactionObservation): void {
  const { ownEntities, rangedEvents, tick } = observation;
  const ownIds = new Set(ownEntities.map(({ entityId }) => entityId));
  for (const event of rangedEvents ?? []) {
    // Aliases only identify a projectile within this observer's event stream.
    if (event.kind === 'impact') volley.impacts.set(event.projectileId, event);
    else if (event.shooterId && ownIds.has(event.shooterId))
      volley.releases.set(event.projectileId, event);
  }
  for (const { entityId, rangedState, condition } of ownEntities) {
    if (rangedState?.phase === 'drawing')
      volley.draws.add(`${entityId}:${rangedState.phaseStartedTick}`);
    if (condition?.wounds.some(({ woundId }) => woundId.startsWith('arrow-')))
      if (!volley.firstArrowWound.has(entityId)) volley.firstArrowWound.set(entityId, tick);
    if (condition?.incapacitated && !volley.incapacitated.has(entityId))
      volley.incapacitated.set(entityId, tick);
  }
}

function ammo(entities: Scenario['entities']): number {
  return entities.reduce((sum, { ammunition }) => sum + (ammunition?.arrowsRemaining ?? 0), 0);
}

function describeVolley(
  initialEntities: Scenario['entities'],
  observation: FactionObservation,
  volley: ObservedVolley,
) {
  const { ownEntities, factionId, projectiles } = observation;
  const startingArrows = ammo(initialEntities.filter((entity) => entity.factionId === factionId));
  const arrowsRemaining = ammo(ownEntities);
  const releases = startingArrows - arrowsRemaining;
  const liveIds = new Set(projectiles?.map(({ projectileId }) => projectileId));
  const impacts = impactCounts();
  let observedActiveAtEnd = 0;
  let observedFriendlyBodyHits = 0;
  let lastReleaseTick: number | null = null;
  let firstReleaseTick: number | null = null;
  for (const { projectileId, tick } of volley.releases.values()) {
    firstReleaseTick = Math.min(firstReleaseTick ?? tick, tick);
    lastReleaseTick = Math.max(lastReleaseTick ?? tick, tick);
    const impact = volley.impacts.get(projectileId);
    if (impact) {
      impacts[impact.result] += 1;
      if (
        impact.result === 'body-hit' &&
        (impact.friendlyFire || ownEntities.some(({ entityId }) => entityId === impact.targetId))
      )
        observedFriendlyBodyHits += 1;
    } else if (liveIds.has(projectileId)) observedActiveAtEnd += 1;
  }
  const observedImpacts = Object.values(impacts).reduce((sum, count) => sum + count, 0);
  const arrowWounds = ownEntities.flatMap(({ condition }) =>
    (condition?.wounds ?? []).filter(({ woundId }) => woundId.startsWith('arrow-')),
  );
  const incapacityAfterArrowWound = ownEntities.flatMap(({ entityId, condition }) => {
    const firstArrowWoundTick = volley.firstArrowWound.get(entityId);
    const incapacitatedTick = volley.incapacitated.get(entityId);
    if (firstArrowWoundTick === undefined || incapacitatedTick === undefined) return [];
    return [
      {
        entityId,
        firstArrowWoundTick,
        incapacitatedTick,
        elapsedTicks: incapacitatedTick - firstArrowWoundTick,
        hasOtherWounds: condition!.wounds.some(({ woundId }) => !woundId.startsWith('arrow-')),
      },
    ];
  });
  return {
    factionId,
    firing: {
      startingArrows,
      arrowsRemaining,
      drawStarts: volley.draws.size,
      drawsStillInProgressAtEnd: ownEntities.filter(
        ({ rangedState }) => rangedState?.phase === 'drawing' || rangedState?.phase === 'aiming',
      ).length,
      releases,
      firstReleaseTick,
      lastReleaseTick,
      releasesWithoutObservedEvent: releases - volley.releases.size,
      impacts,
      misses: impacts['ground-hit'] + impacts['out-of-bounds'] + impacts.expired,
      observedFriendlyBodyHits,
      observedActiveAtEnd,
      releasesWithUnknownDisposition: releases - observedImpacts - observedActiveAtEnd,
    },
    receiving: {
      arrowWounds: arrowWounds.length,
      worstArrowWoundSeverity: Math.max(0, ...arrowWounds.map(({ severity }) => severity)),
      incapacitated: volley.incapacitated.size,
      incapacityAfterArrowWound,
    },
  };
}

interface QualificationCase {
  readonly scenario: Scenario;
  readonly finalTick: number;
  readonly orders?: readonly (readonly [string, CommandOrder])[];
  readonly caseSuffix?: string;
}

type GroupOrderSnapshot = Pick<FactionObservation['ownGroups'][number], 'groupId' | 'activeOrder'>;

interface ShootIntentTransition {
  readonly factionId: string;
  readonly tick: number;
  readonly before?: GroupOrderSnapshot;
  readonly after?: GroupOrderSnapshot;
}

function summarizeShootIntentTransitions(
  transitions: readonly ShootIntentTransition[],
  commands: ReplayTrace['commands'],
) {
  const counts: Record<string, { total: number; withMatchingExecutedOrder: number }> = {};
  for (const { before, after, tick, factionId } of transitions) {
    let transition = 'unknown-group';
    let matched = false;
    if (before && after && before.groupId === after.groupId) {
      transition = `${before.activeOrder.kind}-to-${after.activeOrder.kind}`;
      matched = commands.some(
        ({ boundFactionId, command, outcome }) =>
          boundFactionId === factionId &&
          command.groupId === after.groupId &&
          command.order.kind === after.activeOrder.kind &&
          outcome.status === 'executed' &&
          outcome.executeTick === tick,
      );
    }
    const count = (counts[transition] ??= { total: 0, withMatchingExecutedOrder: 0 });
    count.total += 1;
    if (matched) count.withMatchingExecutedOrder += 1;
  }
  return counts;
}

function summarizeDrawDiagnostics(
  events: readonly RangedDiagnosticEvent[],
  observation: FactionObservation,
  releaseCount: number,
) {
  const active = new Set<string>();
  const cancellations: Partial<
    Record<
      Extract<RangedDiagnosticEvent, { kind: 'cancelled' }>['reason'],
      Record<'drawing' | 'aiming', number>
    >
  > = {};
  let drawsStarted = 0;
  let released = 0;
  for (const event of events) {
    if (event.factionId !== observation.factionId) continue;
    if (event.kind === 'draw-started') {
      if (active.has(event.entityId)) throw new Error(`Overlapping draws for ${event.entityId}.`);
      active.add(event.entityId);
      drawsStarted += 1;
    } else {
      if (!active.delete(event.entityId))
        throw new Error(`Missing draw start for ${event.entityId} at tick ${event.tick}.`);
      if (event.kind === 'released') released += 1;
      else if (event.kind === 'cancelled') {
        const byPhase = (cancellations[event.reason] ??= { drawing: 0, aiming: 0 });
        byPhase[event.phase] += 1;
      }
    }
  }
  const cutoff = { drawing: 0, aiming: 0 };
  for (const { entityId, rangedState } of observation.ownEntities) {
    const phase = rangedState?.phase;
    if (phase === 'drawing' || phase === 'aiming') {
      if (!active.delete(entityId)) throw new Error(`Untraced active draw for ${entityId}.`);
      cutoff[phase] += 1;
    }
  }
  if (active.size || releaseCount !== released)
    throw new Error(
      `Authoritative draw diagnostics do not reconcile for ${observation.factionId}.`,
    );
  return { drawsStarted, released, cancellations, cutoff };
}

async function qualify(
  { scenario, finalTick, orders = [], caseSuffix }: QualificationCase,
  traceDir: string | undefined,
) {
  const battleId = `arrow-effectiveness-${scenario.scenarioId}-${scenario.seed}`;
  const traceFile = `${battleId}${caseSuffix ? `-${caseSuffix}` : ''}.json`;
  const diagnosticEvents: RangedDiagnosticEvent[] = [];
  const shootIntentTransitions: ShootIntentTransition[] = [];
  const previous = new Map<string, FactionObservation>();
  const session = new BattleSession(
    battleId,
    scenario,
    createRapierSpatialQueries,
    rangedDiagnostics ? (event) => diagnosticEvents.push(event) : undefined,
  );
  const volleys = new Map(
    scenario.factionIds.map((id) => [
      id,
      {
        releases: new Map<string, Release>(),
        impacts: new Map<string, Impact>(),
        draws: new Set<string>(),
        firstArrowWound: new Map<string, number>(),
        incapacitated: new Map<string, number>(),
      } satisfies ObservedVolley,
    ]),
  );
  try {
    if (rangedDiagnostics)
      for (const id of scenario.factionIds) previous.set(id, session.observe(id));
    for (const [groupId, order] of orders) {
      const { status } = session.submit('reed', {
        schemaVersion: 1,
        battleId,
        commandId: `opening-${groupId}`,
        issuerFactionId: 'reed',
        groupId,
        groupRevision: 1,
        order,
      });
      if (status !== 'accepted') throw new Error(`${battleId} rejected the ${groupId} order.`);
    }
    while (session.tick < finalTick && !session.battleFinished) {
      const eventOffset = diagnosticEvents.length;
      session.advanceTicks(1);
      const newEvents = rangedDiagnostics ? diagnosticEvents.slice(eventOffset) : [];
      for (const [id, volley] of volleys) {
        const observation = session.observe(id);
        observeTick(volley, observation);
        if (!rangedDiagnostics) continue;
        const preceding = previous.get(id);
        for (const event of newEvents) {
          if (
            event.factionId !== id ||
            event.kind !== 'cancelled' ||
            event.reason !== 'shoot-intent-ended'
          )
            continue;
          shootIntentTransitions.push({
            factionId: id,
            tick: event.tick,
            before: preceding?.ownGroups.find(({ memberIds }) =>
              memberIds.includes(event.entityId),
            ),
            after: observation.ownGroups.find(({ memberIds }) =>
              memberIds.includes(event.entityId),
            ),
          });
        }
        previous.set(id, observation);
      }
    }

    const trace = session.exportTrace();
    replayTrace(trace, createRapierSpatialQueries).dispose();
    if (traceDir) await writeFile(join(traceDir, traceFile), `${JSON.stringify(trace)}\n`);
    const factions = trace.finalObservations!.map((observation) => {
      const volley = describeVolley(
        scenario.entities,
        observation,
        volleys.get(observation.factionId)!,
      );
      return rangedDiagnostics
        ? {
            ...volley,
            drawDiagnostics: summarizeDrawDiagnostics(
              diagnosticEvents,
              observation,
              volley.firing.releases,
            ),
          }
        : volley;
    });
    for (const { firing, factionId } of factions) {
      if (
        firing.releasesWithUnknownDisposition < 0 ||
        firing.releasesWithoutObservedEvent < 0 ||
        (scenario.contactPolicy === 'all-visible-sandbox' &&
          (firing.releasesWithUnknownDisposition > 0 || firing.releasesWithoutObservedEvent > 0))
      )
        throw new Error(`${battleId} could not reconcile ${factionId}'s ammunition and events.`);
    }
    return {
      scenarioId: scenario.scenarioId,
      ...(bowCommitment
        ? {
            rulesetId: scenario.rulesetId,
            terminalArchers: trace.finalObservations!.flatMap(({ ownEntities }) =>
              ownEntities
                .filter(({ equipment }) => equipment?.ranged)
                .map(({ entityId, condition, moraleState }) => ({
                  entityId,
                  stamina: condition?.stamina,
                  morale: condition?.morale,
                  status: moraleState?.status,
                  incapacitated: condition?.incapacitated ?? false,
                })),
            ),
          }
        : {}),
      seed: scenario.seed,
      finalTick: trace.finalTick,
      outcome: trace.finalObservations![0].battleOutcome,
      factions,
      ...(rangedDiagnostics
        ? {
            shootIntentTransitions: summarizeShootIntentTransitions(
              shootIntentTransitions,
              trace.commands,
            ),
          }
        : {}),
      replay: 'exact' as const,
    };
  } finally {
    session.dispose();
  }
}

function stationaryTarget(seed: number, shieldBearing: ShieldBearing): QualificationCase {
  const scenario = createRangedScenario();
  const [archer] = scenario.entities;
  const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const targetFacing = shieldBearing === 'front' ? 0 : Math.PI;
  archer.positionMeters.x = 0;
  archer.ammunition = { arrowsRemaining: 1 };
  target.positionMeters.x = 0;
  target.facingRadians = targetFacing;
  scenario.scenarioId = `stationary-shield-${shieldBearing}`;
  scenario.seed = seed;
  scenario.entities = [archer, target];
  scenario.groups[0].memberIds = [archer.entityId];
  scenario.groups[0].initialFormation!.filesPerRank = 1;
  scenario.groups[1].memberIds = [target.entityId];
  scenario.groups[1].initialFormation = {
    filesPerRank: 1,
    facingRadians: targetFacing,
    stance: 'shieldwall',
  };
  return { scenario, finalTick: 420, orders: [['reed-archers', { kind: 'shoot' }]] };
}

const { values } = parseArgs({
  options: {
    'trace-dir': { type: 'string' },
    'ranged-diagnostics': { type: 'boolean' },
    'bow-commitment': { type: 'boolean' },
    'combined-size': { type: 'string' },
    'combined-seed': { type: 'string', multiple: true },
    'combined-only': { type: 'boolean' },
  },
});
const traceDir = values['trace-dir'];
const rangedDiagnostics = values['ranged-diagnostics'] ?? false;
const bowCommitment = values['bow-commitment'] ?? false;
const rawSize = values['combined-size'] ?? '24';
if (rawSize !== '24' && rawSize !== '80') throw new Error('--combined-size must be 24 or 80.');
const combinedSize = rawSize === '24' ? 24 : 80;
const combinedSeeds = values['combined-seed']?.map((value) => {
  const seed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(seed) || seed > 4_294_967_295)
    throw new Error('--combined-seed must be a decimal integer from 0 to 4294967295.');
  return seed;
}) ?? [13_116, 13_117, 13_118, 13_119];
if (new Set(combinedSeeds).size !== combinedSeeds.length)
  throw new Error('--combined-seed values must be unique.');
const combinedOnly = values['combined-only'] ?? false;
if (traceDir) await mkdir(traceDir, { recursive: true });
await initializeRapier();

const mixedScenario = createRangedSkirmishScenario();
const mixed = combinedOnly
  ? null
  : await qualify(
      {
        scenario: mixedScenario,
        finalTick: mixedScenario.skirmish!.timeLimitTicks,
        orders: [
          ['reed-wall', { kind: 'engage' }],
          ['reed-reserve', { kind: 'shoot' }],
        ],
      },
      traceDir,
    );

async function qualifyCombined(commitment: boolean) {
  const cases = [];
  for (const seed of combinedSeeds) {
    const scenario = createCombinedSkirmishScenario(combinedSize, { bowCommitment: commitment });
    scenario.seed = seed;
    scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
    cases.push(
      await qualify(
        {
          scenario,
          finalTick: scenario.skirmish!.timeLimitTicks,
          ...(commitment ? { caseSuffix: 'bow-commitment' } : {}),
        },
        traceDir,
      ),
    );
  }
  return cases;
}

const [combined, ...combinedReplicates] = await qualifyCombined(false);
const bowCommitmentCases = bowCommitment ? await qualifyCombined(true) : [];

const stationaryTrials = [];
if (!combinedOnly) {
  for (const seed of Array.from({ length: 8 }, (_, index) => 16_000 + index)) {
    const shieldFront = await qualify(stationaryTarget(seed, 'front'), traceDir);
    const shieldBack = await qualify(stationaryTarget(seed, 'back'), traceDir);
    stationaryTrials.push({ seed, shieldFront, shieldBack });
  }
}

process.stdout.write(
  `${JSON.stringify(
    {
      measurement: {
        releases: 'Own ammunition spent, checked against unique shooter-attributed release events.',
        dispositions:
          'Own release joined to impact or sampled active projectile within the same faction view. Unseen impacts remain unknown.',
        draws:
          'Observed draw starts, with draws and aims still active at the final tick reported separately. Available shots that never reached draw are unmeasured.',
        health:
          'Arrow wounds by authoritative wound source prefix. Time from first arrow wound to incapacity is descriptive when other wounds contributed.',
        tickHz: mixedScenario.tickHz,
      },
      mixed,
      combined,
      combinedReplicates,
      ...(bowCommitment ? { bowCommitmentCases } : {}),
      stationary: { distanceMeters: 24, cutoffTick: 420, trials: stationaryTrials },
    },
    null,
    2,
  )}\n`,
);
