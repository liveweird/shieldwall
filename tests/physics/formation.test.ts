import { describe, expect, it } from 'vitest';

import {
  runFormationBenchmark,
  runPhysicsBenchmark,
} from '../../src/prototype/physics/index.js';

describe('headless formation feasibility benchmark', () => {
  it(
    'profiles movement, obstacles and crowd compression in a dense 200-agent fixture',
    async () => {
      const report = await runFormationBenchmark({
        agentCount: 200,
        seed: 404,
        ticks: 2_400,
        warmupTicks: 30,
      });

      expect(report.outcome.clearedObstacle).toBe(200);
      expect(report.outcome.enteredFord).toBeGreaterThanOrEqual(180);
      expect(report.outcome.clearedFord).toBeGreaterThanOrEqual(180);
      expect(report.outcome.clearedFord).toBeLessThanOrEqual(report.outcome.enteredFord);
      expect(report.outcome.completionRate).toBeGreaterThanOrEqual(0.9);
      expect(report.outcome.meanProgress).toBeGreaterThan(0.95);
      expect(report.queries.shapeCasts).toBeGreaterThan(100_000);
      expect(report.queries.blockedCasts).toBeGreaterThan(0);
      expect(report.overlap.peakPairs).toBeGreaterThan(0);
      expect(report.queries.staticIntersections).toBe(0);
      expect(report.queries.fixtures).toEqual({
        centralObstacleBlocked: true,
        northBankBlocked: true,
        southBankBlocked: true,
        fordClear: true,
      });
      // Soft agent avoidance is deliberately measured as a risk in this spike.
      expect(report.overlap.peakPenetrationMeters).toBeGreaterThan(0);
      expect(report.timing.sampleCount).toBe(2_370);
      expect(report.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    },
    30_000,
  );

  it(
    'repeats the deterministic simulation while keeping timing out of its fingerprint',
    async () => {
      const report = await runPhysicsBenchmark({
        agentCount: 40,
        seed: 12345,
        ticks: 1_800,
        warmupTicks: 20,
        repeats: 2,
      });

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
