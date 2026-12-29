import { beforeAll, expect, it } from 'vitest';
import type { AnimalReplayState } from '../../packages/contracts/src/index.js';
import { mountedPassageRun } from '../../packages/simulation/src/headless.js';
import { mountedFordTraversalProfile } from '../../packages/simulation/src/mountedFordTraversal.js';
import {
  MOUNTED_PASSAGE_RIDERS,
  type MountedPassageCase,
} from '../../packages/simulation/src/mountedPassageScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { distanceSquared, segmentsWithinDistance } from '../../packages/simulation/src/spatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { terrainGatesForRuleset } from '../../packages/simulation/src/terrainBottlenecks.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';

beforeAll(async () => {
  await initializeRapier();
});

const [south, north] = MOUNTED_PASSAGE_RIDERS;
interface Claim {
  winnerId: string;
  yieldingId: string;
  gate: NarrowGate;
  radius: number;
}

function exercise(control: MountedPassageCase) {
  const run = mountedPassageRun(control);
  const model = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
  const profile = mountedFordTraversalProfile('horse-v1', 82, 0);
  const gates = terrainGatesForRuleset(model, profile, run.scenario.rulesetId);
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internal = battle as unknown as {
      animals: { states: readonly AnimalReplayState[] };
      mountedPassageTraffic: { claims: ReadonlyMap<string, Claim>; waiting: ReadonlySet<string> };
    };
    let previous = internal.animals.states;
    let originalClaim: Claim | undefined;
    let handoff: number | undefined;
    let heldPhysically = false;
    let peakDepth = 0;
    let minimumSpacing = Infinity;
    const entries = new Map<string, number>();
    const arrivals = new Map<string, number>();
    let view = battle.observe('reed');

    for (let tick = 0; tick < run.finalTick; tick++) {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(battle.submit(boundFactionId, command).status).toBe('accepted');
      battle.advanceTicks(1);
      const next = internal.animals.states;
      view = battle.observe('reed');
      const claim = internal.mountedPassageTraffic.claims.get('reed');
      originalClaim ??= claim;
      if (originalClaim && !claim) handoff ??= view.tick;
      const gate = gates[0];
      if (gate) {
        const occupants = next.filter(({ positionMeters }) =>
          gateContainsPoint(gate, positionMeters, profile.radiusMeters),
        );
        expect(occupants.length).toBeLessThanOrEqual(1);
        for (const { entityId } of occupants)
          if (!entries.has(entityId)) entries.set(entityId, view.tick);
      }
      const sweeps = next.map(({ positionMeters }, index) => ({
        from: previous[index].positionMeters,
        to: positionMeters,
      }));
      for (const sweep of sweeps) {
        const { from, to } = sweep;
        const travelled = Math.hypot(to.x - from.x, to.z - from.z);
        expect(travelled).toBeLessThan(0.2);
        if (travelled > 0) expect(model.inspectSweep(sweep, profile).traversable).toBe(true);
        peakDepth = Math.max(peakDepth, model.sample(to)!.waterDepthMeters);
      }
      expect(segmentsWithinDistance(sweeps[0], sweeps[1], profile.radiusMeters * 2 - 1e-8)).toBe(
        false,
      );
      minimumSpacing = Math.min(
        minimumSpacing,
        Math.sqrt(distanceSquared(sweeps[0].to, sweeps[1].to)),
      );
      previous = next;
      if (claim) {
        const waitingHorse = next.find(({ entityId }) => entityId === claim.yieldingId)!;
        const waitingRider = MOUNTED_PASSAGE_RIDERS.find(
          ({ horseId }) => horseId === claim.yieldingId,
        )!;
        expect(waitingHorse.positionMeters).toMatchObject(waitingRider.horseStart);
        expect(internal.mountedPassageTraffic.waiting.has(claim.yieldingId)).toBe(true);
        expect(
          view.ownGroups.find(({ groupId }) => groupId === waitingRider.groupId)?.movement,
        ).toMatchObject({
          status: 'blocked',
          reason: 'occupied',
        });
      }
      if (control === 'held' && view.tick >= 225 && view.tick <= 289) {
        const holder = view.ownGroups.find(({ groupId }) => groupId === south.groupId)!;
        const horse = next.find(({ entityId }) => entityId === south.horseId)!;
        expect(holder.activeOrder.kind).toBe('hold');
        expect(gateContainsPoint(gate, horse.positionMeters, profile.radiusMeters)).toBe(true);
        expect(claim).toBe(originalClaim);
        expect(handoff).toBeUndefined();
        heldPhysically = true;
      }
      if (handoff === view.tick) {
        const horse = next.find(({ entityId }) => entityId === originalClaim!.winnerId)!;
        expect(gateContainsPoint(gate, horse.positionMeters, profile.radiusMeters)).toBe(false);
      }
      for (const { groupId, movement } of view.ownGroups)
        if (movement?.status === 'arrived' && !arrivals.has(groupId))
          arrivals.set(groupId, view.tick);
      if (arrivals.size === 2) break;
    }
    const trace = battle.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return {
      originalClaim,
      arrivals,
      entries,
      handoff,
      heldPhysically,
      peakDepth,
      minimumSpacing,
      gates,
      view,
    };
  } finally {
    battle.dispose();
  }
}

it.each(['south-first', 'north-first', 'held'] as const)(
  'reserves the healthy mounted neck and waits for physical clearance in %s',
  (control) => {
    const result = exercise(control);
    const leader = control === 'north-first' ? north : south;
    const waiter = control === 'north-first' ? south : north;
    expect(result.gates).toHaveLength(1);
    expect(result.gates[0].passage).toBeDefined();
    expect(result.originalClaim).toMatchObject({
      winnerId: leader.horseId,
      yieldingId: waiter.horseId,
    });
    expect(result.entries.get(leader.horseId)).toBeLessThan(result.handoff!);
    expect(result.entries.get(waiter.horseId)).toBeGreaterThan(result.handoff!);
    expect(result.arrivals.size).toBe(2);
    expect(result.peakDepth).toBeCloseTo(0.82, 5);
    expect(result.minimumSpacing).toBeGreaterThanOrEqual(2.44 - 1e-8);
    if (control === 'held') {
      expect(result.heldPhysically).toBe(true);
      expect(result.handoff).toBeGreaterThan(290);
    }
    for (const rider of MOUNTED_PASSAGE_RIDERS) {
      const body = result.view.ownEntities.find(({ entityId }) => entityId === rider.riderId)!;
      expect(distanceSquared(body.positionMeters, rider.destinationMeters)).toBeLessThanOrEqual(
        0.12 ** 2,
      );
    }
  },
  20_000,
);

it('does not claim a ford without a viable capability-specific route', () => {
  const deep = exercise('deep');
  const foot = exercise('on-foot');
  for (const result of [deep, foot]) {
    expect(result.originalClaim).toBeUndefined();
    expect(result.arrivals.size).toBe(0);
    expect(result.view.ownGroups.every(({ movement }) => movement?.reason === 'no-route')).toBe(
      true,
    );
  }
  expect(deep.gates).toEqual([]);
  expect(foot.gates).toHaveLength(1);
  expect(foot.view.mounts).toEqual([]);

  const run = mountedPassageRun();
  const terrain = new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
  const injured = mountedFordTraversalProfile('horse-v1', 82, 0.6);
  for (const profile of [INFANTRY_TRAVERSAL_PROFILE, injured])
    expect(terrainGatesForRuleset(terrain, profile, run.scenario.rulesetId)).toEqual([]);
}, 20_000);
