export type FormationLayout = 'wide' | 'column';

export interface FormationBenchmarkOptions {
  /** Wide compression baseline or preordered ford-column queue fixture. */
  layout?: FormationLayout;
  /** Seed for initial placement and per-agent speed variation. */
  seed?: number;
  /** Number of kinematic agents. The feasibility target is 200. */
  agentCount?: number;
  /** Fixed simulation steps, including unmeasured warm-up steps. */
  ticks?: number;
  /** Authoritative fixed-step frequency. */
  tickRate?: number;
  /** Initial steps omitted from wall-clock timing samples. */
  warmupTicks?: number;
}

export interface PhysicsBenchmarkOptions extends FormationBenchmarkOptions {
  /** Same-seed simulation runs used for the determinism comparison. */
  repeats?: number;
}

export interface TimingDistribution {
  sampleCount: number;
  totalMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

export interface FormationBenchmarkReport {
  config: Required<FormationBenchmarkOptions>;
  simulationSeconds: number;
  outcome: {
    finishedAgents: number;
    completionRate: number;
    meanProgress: number;
    clearedObstacle: number;
    enteredFord: number;
    clearedFord: number;
  };
  congestion: {
    congestedTicks: number;
    longestStreakTicks: number;
    recovered: boolean;
    recoveryTick: number | null;
    peakStalledFraction: number;
    stalledAgentsAtEnd: number;
  };
  overlap: {
    meanPairsPerTick: number;
    peakPairs: number;
    peakPenetrationMeters: number;
    finalPairs: number;
    finalPeakPenetrationMeters: number;
  };
  queries: {
    shapeCasts: number;
    blockedCasts: number;
    staticIntersections: number;
    fixtures: {
      centralObstacleBlocked: boolean;
      northBankBlocked: boolean;
      southBankBlocked: boolean;
      fordClear: boolean;
    };
  };
  timing: TimingDistribution;
  fingerprint: string;
}

export interface ProjectileSweepResult {
  hit: boolean;
  speedMetersPerSecond: number;
  stepSeconds: number;
  travelMeters: number;
  timeOfImpact: number | null;
  impactDistanceMeters: number | null;
}

export interface PhysicsBenchmarkReport {
  formatVersion: 1;
  engine: '@dimforge/rapier3d-compat@0.21.0';
  formation: FormationBenchmarkReport;
  projectile: ProjectileSweepResult;
  determinism: {
    repeats: number;
    consistent: boolean;
    fingerprints: string[];
  };
}
