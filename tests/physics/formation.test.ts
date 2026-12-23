import { describe, expect, it } from 'vitest';

import {
  runFormationBenchmark,
  runPhysicsBenchmark,
} from '../../src/prototype/physics/index.js';

describe('headless formation feasibility benchmark', () => {
  it(
    'keeps spacing while a preordered 200-agent column queues through the ford',
    async () => {
      const benchmark = await runPhysicsBenchmark({
        layout: 'column',
        agentCount: 200,
        seed: 404,
        ticks: 2_400,
        warmupTicks: 30,
        repeats: 2,
      });
      const report = benchmark.formation;

      expect(report.config.layout).toBe('column');
      expect(benchmark.determinism.consistent).toBe(true);
      expect(new Set(benchmark.determinism.fingerprints)).toHaveLength(1);

      expect(report.outcome.clearedObstacle).toBe(200);
      expect(report.outcome.enteredFord).toBe(200);
      expect(report.outcome.clearedFord).toBe(200);
      expect(report.outcome.clearedFord).toBeLessThanOrEqual(report.outcome.enteredFord);
      expect(report.outcome.finishedAgents).toBe(200);
      expect(report.outcome.completionRate).toBe(1);
      expect(report.outcome.meanProgress).toBe(1);
      expect(report.congestion.stalledAgentsAtEnd).toBe(0);
      expect(report.queries.shapeCasts).toBeGreaterThan(100_000);
      expect(report.overlap.peakPairs).toBe(0);
      expect(report.queries.staticIntersections).toBe(0);
      expect(report.queries.fixtures).toEqual({
        centralObstacleBlocked: true,
        northBankBlocked: true,
        southBankBlocked: true,
        fordClear: true,
      });
      expect(report.overlap.peakPenetrationMeters).toBe(0);
      expect(report.overlap.finalPairs).toBe(0);
      expect(report.overlap.finalPeakPenetrationMeters).toBe(0);
      expect(report.timing.sampleCount).toBe(2_370);
      expect(report.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    },
    30_000,
  );

  it(
    'retains the dense wide-layout collision and congestion baseline',
    async () => {
      const report = await runPhysicsBenchmark({
        layout: 'wide', agentCount: 200, seed: 404, ticks: 2_400, warmupTicks: 60, repeats: 2,
      });
      expect(report.determinism.consistent).toBe(true);
      expect(report.formation.queries.blockedCasts).toBeGreaterThan(0);
      expect(report.formation.queries.staticIntersections).toBe(0);
      expect(report.formation.outcome.clearedObstacle).toBe(200);
      expect(report.formation.outcome.finishedAgents).toBeGreaterThanOrEqual(195);
    },
    30_000,
  );

  it(
    'preserves the wide-layout route and repeats deterministic trajectories',
    async () => {
      const report = await runPhysicsBenchmark({
        layout: 'wide',
        agentCount: 40,
        seed: 12345,
        ticks: 1_800,
        warmupTicks: 20,
        repeats: 2,
      });

      expect(report.formation.config.layout).toBe('wide');

      expect(report.determinism.consistent).toBe(true);
      const perturbedSeed = await runFormationBenchmark({
        agentCount: 40, seed: 12346, ticks: 1_800, warmupTicks: 20,
      });
      expect(perturbedSeed.fingerprint).not.toBe(report.formation.fingerprint);
      expect(new Set(report.determinism.fingerprints)).toHaveLength(1);
      expect(report.formation.outcome.clearedFord).toBe(40);
      expect(report.formation.outcome.finishedAgents).toBe(40);
      expect(report.formation.queries.staticIntersections).toBe(0);
      expect(report.projectile.hit).toBe(true);
    },
    30_000,
  );
});
