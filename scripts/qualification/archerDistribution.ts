import { deepStrictEqual, ok } from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { ArcherFocus, Scenario } from '../../packages/contracts/src/index.js';
import { createVolleyYardScenario } from '../../packages/simulation/src/archerDistributionScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TERRAIN_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { applyTerrain, sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

function populationScenario(distribute: boolean): Scenario {
  const size = 100;
  const base = createVolleyYardScenario();
  const bounds = { minX: -55, maxX: 55, minZ: -22, maxZ: 22 };
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of base.factionIds) {
    const reed = factionId === 'reed';
    for (let groupIndex = 0; groupIndex < size / 10; groupIndex += 1) {
      const groupId = `${factionId}-volleys-${groupIndex + 1}`;
      const memberIds = Array.from({ length: 10 }, (_, file) => {
        const entityId = `${groupId}-${file + 1}`;
        entities.push({
          ...structuredClone(base.entities[0]),
          entityId,
          factionId,
          positionMeters: { x: (groupIndex * 10 + file - 49.5) * 0.87, y: 0, z: reed ? -9 : 9 },
          facingRadians: reed ? 0 : Math.PI,
          ammunition: { arrowsRemaining: 3 },
        });
        return entityId;
      });
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialOrder: { kind: 'shoot' },
        initialFormation: { filesPerRank: 10, facingRadians: reed ? 0 : Math.PI },
        initialFormationSpacing: 'authored',
      });
    }
  }

  return applyTerrain(
    {
      ...base,
      scenarioId: distribute ? 'volley-yard-200' : 'volley-yard-200-legacy',
      rulesetId: distribute ? base.rulesetId : TERRAIN_RULESET_ID,
      arenaBoundsMeters: bounds,
      entities,
      groups,
    },
    sampleTerrain(
      bounds,
      55,
      22,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
  );
}

function focusSummary(focus: readonly ArcherFocus[]) {
  const counts = new Map<string, number>();
  for (const { targetId } of focus) counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
  return {
    archers: focus.length,
    uniqueTargets: counts.size,
    maximumPerTarget: Math.max(0, ...counts.values()),
  };
}

await initializeRapier();
for (const distribute of [false, true]) {
  const scenario = populationScenario(distribute);
  const battle = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  try {
    const samples: number[] = [];
    let opening: Record<string, ReturnType<typeof focusSummary>> | undefined;
    let peakVisibleArrows = 0;
    for (let tick = 0; tick < 160; tick += 1) {
      const start = performance.now();
      battle.advanceTicks(1);
      samples.push(performance.now() - start);
      const views = scenario.factionIds.map((factionId) => battle.observe(factionId));
      if (
        distribute &&
        !opening &&
        views.every(({ archerFocus }) => (archerFocus?.length ?? 0) > 85)
      )
        opening = Object.fromEntries(
          views.map(({ factionId, archerFocus }) => [factionId, focusSummary(archerFocus!)]),
        );
      peakVisibleArrows = Math.max(
        peakVisibleArrows,
        ...views.map(({ projectiles }) => projectiles?.length ?? 0),
      );
    }
    const trace = battle.exportTrace();
    const arrowsRemaining = trace.finalObservations!.reduce(
      (remaining, { ownEntities }) =>
        remaining +
        ownEntities.reduce((sum, { ammunition }) => sum + ammunition!.arrowsRemaining, 0),
      0,
    );
    const releases = scenario.entities.length * 3 - arrowsRemaining;
    ok(releases >= 200);
    if (distribute) {
      ok(opening !== undefined);
      ok(Object.values(opening).every(({ uniqueTargets }) => uniqueTargets >= 80));
    }
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      deepStrictEqual(replay.exportTrace(), trace);
    } finally {
      replay.dispose();
    }

    samples.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        ruleset: scenario.rulesetId,
        actors: scenario.entities.length,
        ticks: samples.length,
        opening,
        releases,
        peakVisibleArrows,
        meanTickMs: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
        p95TickMs: samples[Math.ceil(samples.length * 0.95) - 1],
        maximumTickMs: samples.at(-1),
        exactReplay: true,
      }),
    );
  } finally {
    battle.dispose();
  }
}
