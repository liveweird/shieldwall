import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type {
  CommandOrder,
  FactionObservation,
  RangedEvent,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { createCombinedSkirmishScenario } from '../../packages/simulation/src/combinedSkirmishScenario.js';
import {
  createRangedScenario,
  createRangedSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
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
}

async function qualify(
  { scenario, finalTick, orders = [] }: QualificationCase,
  traceDir: string | undefined,
) {
  const battleId = `arrow-effectiveness-${scenario.scenarioId}-${scenario.seed}`;
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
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
      session.advanceTicks(1);
      for (const [id, volley] of volleys) observeTick(volley, session.observe(id));
    }

    const trace = session.exportTrace();
    replayTrace(trace, createRapierSpatialQueries).dispose();
    if (traceDir) await writeFile(join(traceDir, `${battleId}.json`), `${JSON.stringify(trace)}\n`);
    const factions = trace.finalObservations!.map((observation) =>
      describeVolley(scenario.entities, observation, volleys.get(observation.factionId)!),
    );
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
      seed: scenario.seed,
      finalTick: trace.finalTick,
      outcome: trace.finalObservations![0].battleOutcome,
      factions,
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

const { values } = parseArgs({ options: { 'trace-dir': { type: 'string' } } });
const traceDir = values['trace-dir'];
if (traceDir) await mkdir(traceDir, { recursive: true });
await initializeRapier();

const mixedScenario = createRangedSkirmishScenario();
const mixed = await qualify(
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
const combinedCases = [];
for (const seed of [13_116, 13_117, 13_118, 13_119]) {
  const scenario = createCombinedSkirmishScenario();
  scenario.seed = seed;
  scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
  combinedCases.push(
    await qualify({ scenario, finalTick: scenario.skirmish!.timeLimitTicks }, traceDir),
  );
}
const [combined, ...combinedReplicates] = combinedCases;

const stationaryTrials = [];
for (const seed of Array.from({ length: 8 }, (_, index) => 16_000 + index)) {
  const shieldFront = await qualify(stationaryTarget(seed, 'front'), traceDir);
  const shieldBack = await qualify(stationaryTarget(seed, 'back'), traceDir);
  stationaryTrials.push({ seed, shieldFront, shieldBack });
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
      stationary: { distanceMeters: 24, cutoffTick: 420, trials: stationaryTrials },
    },
    null,
    2,
  )}\n`,
);
