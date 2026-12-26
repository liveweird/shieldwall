import { pathToFileURL } from 'node:url';
import type { FactionObservation, Scenario } from '../../packages/contracts/src/index.js';
import {
  COVER_ROUTE_ARCHER_STATES,
  COVER_ROUTE_BUILDING_ID,
  createCoverRouteScenario,
} from '../../packages/simulation/src/coverRouteScenario.js';
import { runCoverRouteTrial } from '../../packages/simulation/src/headless.js';
import {
  canSeeContact,
  createBattleVisibilityGeometry,
} from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { WEATHER_V2_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

export function measureCoverRouteTrial(scenario: Scenario) {
  const hillLine = scenario.groups.find(({ groupId }) => groupId === 'hill-wall')!;
  const memberIds = new Set(hillLine.memberIds);
  const building = scenario.obstacles!.find(
    ({ obstacleId }) => obstacleId === COVER_ROUTE_BUILDING_ID,
  )!;
  const { minZ, maxZ, minX, maxX } = building.boundsMeters;
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const geometry = createBattleVisibilityGeometry(scenario.obstacles!, terrain);
  const arrowBodyHits = new Set<string>();
  const woundIds = new Set<string>();
  const positions: { tick: number; x: number; z: number }[] = [];
  let openingHill: FactionObservation | undefined;
  let archerExposureTicks = 0;
  let previousCenter: { x: number; z: number } | undefined;
  let approachDistanceMeters = 0;
  let passedBuildingTick: number | undefined;
  let firstVisibleArcherTick: number | undefined;
  let side: 'west' | 'east' | undefined;

  const trace = runCoverRouteTrial(scenario, (hill, reed) => {
    const { tick } = hill;
    openingHill ??= hill;
    if (
      firstVisibleArcherTick === undefined &&
      hill.enemyContacts.some(
        ({ visibility, equipment }) => visibility === 'visible' && equipment?.ranged,
      )
    ) {
      firstVisibleArcherTick = tick;
    }
    if (passedBuildingTick !== undefined) return;

    const line = hill.ownEntities.filter(
      ({ entityId, condition }) => memberIds.has(entityId) && !condition?.incapacitated,
    );
    if (line.length === 0) return;
    const center = line.reduce(
      (point, { positionMeters }) => ({
        x: point.x + positionMeters.x / line.length,
        z: point.z + positionMeters.z / line.length,
      }),
      { x: 0, z: 0 },
    );
    if (previousCenter) {
      approachDistanceMeters += Math.hypot(
        center.x - previousCenter.x,
        center.z - previousCenter.z,
      );
    }
    previousCenter = center;
    if (center.z >= midZ) side ??= center.x < midX ? 'west' : 'east';
    if (center.z >= maxZ + 0.5) passedBuildingTick = tick;
    if (tick % 60 === 0 || passedBuildingTick === tick) positions.push({ tick, ...center });

    const archers = reed.ownEntities.filter(
      ({ equipment, condition }) => equipment?.ranged && !condition?.incapacitated,
    );
    archerExposureTicks += reed.enemyContacts.filter(
      (contact) =>
        contact.visibility === 'visible' &&
        contact.meleeState?.phase !== 'incapacitated' &&
        memberIds.has(contact.entityId) &&
        archers.some((archer) =>
          canSeeContact(archer, contact, geometry, reed.environment?.ambientSightRangeMeters),
        ),
    ).length;
    for (const event of hill.rangedEvents ?? []) {
      if (
        event.kind === 'impact' &&
        event.result === 'body-hit' &&
        memberIds.has(event.targetId ?? '')
      ) {
        arrowBodyHits.add(event.eventId);
      }
    }
    for (const warrior of hill.ownEntities.filter(({ entityId }) => memberIds.has(entityId))) {
      for (const wound of warrior.condition?.wounds ?? []) woundIds.add(wound.woundId);
    }
  });
  const orders = trace.commands.filter(
    ({ origin, command }) => origin === 'ai' && command.groupId === hillLine.groupId,
  );
  return {
    report: {
      scenario: scenario.scenarioId,
      seed: scenario.seed,
      ruleset: scenario.rulesetId,
      side: side ?? null,
      passedBuildingTick: passedBuildingTick ?? null,
      approachDistanceMeters,
      archerExposureTicks,
      arrowBodyHits: arrowBodyHits.size,
      wounds: woundIds.size,
      firstVisibleArcherTick: firstVisibleArcherTick ?? null,
      openingVisibleArchers: openingHill?.enemyContacts.filter(
        ({ visibility, equipment }) => visibility === 'visible' && equipment?.ranged,
      ).length,
      orders,
      positions,
      outcome: trace.finalObservations?.find(({ factionId }) => factionId === 'hill')
        ?.battleOutcome,
    },
    openingHill,
    trace,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await initializeRapier();
  const seed = process.argv[2] === undefined ? undefined : Number(process.argv[2]);
  const scenarios = COVER_ROUTE_ARCHER_STATES.map((state) => createCoverRouteScenario(state, seed));
  const baseline = { ...scenarios[0], rulesetId: WEATHER_V2_RULESET_ID };
  const reports = [baseline, ...scenarios].map(
    (scenario) => measureCoverRouteTrial(scenario).report,
  );
  process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`);
}
