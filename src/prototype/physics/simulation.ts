import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import { initializeRapier } from './rapier.js';
import { runProjectileSweep } from './projectile.js';
import type {
  FormationBenchmarkOptions,
  FormationBenchmarkReport,
  FormationLayout,
  PhysicsBenchmarkOptions,
  PhysicsBenchmarkReport,
  TimingDistribution,
} from './types.js';

const AGENT_RADIUS = 0.32;
const AGENT_Y = 0.55;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 } as const;

interface Agent {
  x: number;
  z: number;
  lane: number;
  routeProgress: number;
  finishProgress: number;
  stage: number;
  maxStage: number;
  speed: number;
  enteredFord: boolean;
}

interface NeighbourResult {
  separationX: Float64Array;
  separationZ: Float64Array;
  overlapPairs: number;
  peakPenetration: number;
}

const defaults: Required<FormationBenchmarkOptions> = {
  layout: 'wide',
  seed: 0x5eed_0004,
  agentCount: 200,
  ticks: 2_400,
  tickRate: 60,
  warmupTicks: 60,
};

function validateOptions(options: FormationBenchmarkOptions): Required<FormationBenchmarkOptions> {
  const config = { ...defaults, ...options };
  const integerFields = [
    ['seed', config.seed],
    ['agentCount', config.agentCount],
    ['ticks', config.ticks],
    ['tickRate', config.tickRate],
    ['warmupTicks', config.warmupTicks],
  ] as const;

  for (const [name, value] of integerFields) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${name} must be a non-negative safe integer`);
    }
  }
  if (config.agentCount === 0 || config.tickRate === 0 || config.ticks === 0) {
    throw new RangeError('agentCount, ticks, and tickRate must be greater than zero');
  }
  if (config.warmupTicks >= config.ticks) {
    throw new RangeError('warmupTicks must be less than ticks');
  }
  if (config.layout !== 'wide' && config.layout !== 'column') {
    throw new RangeError('layout must be wide or column');
  }
  if (
    config.seed > 0xffff_ffff ||
    config.agentCount > 1_000 ||
    config.ticks > 36_000 ||
    config.tickRate > 240
  ) {
    throw new RangeError('Fixture limits: uint32 seed, 1000 agents, 36000 ticks, 240 Hz');
  }
  return config;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function formationColumns(count: number, layout: FormationLayout): number {
  return layout === 'column'
    ? Math.min(5, Math.ceil(Math.sqrt(count * 2)))
    : Math.min(20, Math.ceil(Math.sqrt(count * 2)));
}

function createAgents(count: number, seed: number, layout: FormationLayout): Agent[] {
  const random = mulberry32(seed);
  const columns = formationColumns(count, layout);
  const rows = Math.ceil(count / columns);

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const xJitter = (random() - 0.5) * 0.04;
    const zJitter = (random() - 0.5) * 0.04;
    const rowSpacing = layout === 'column' ? 0.86 : 0.72;
    const routeProgress = -row * rowSpacing + xJitter;
    return {
      x: -18 + routeProgress,
      z:
        (column - (columns - 1) / 2) * (layout === 'column' ? 0.9 : 0.72) +
        (layout === 'wide' ? zJitter : 0),
      lane: column,
      routeProgress,
      finishProgress: routeLength(column, columns) + (rows - 1 - row) * rowSpacing,
      stage: 0,
      maxStage: 0,
      enteredFord: false,
      speed: 2.65 + random() * 0.3 + (rows - row) * 0.002,
    };
  });
}

function wideTargetFor(agentIndex: number, agentCount: number, stage: number) {
  const broadColumns = formationColumns(agentCount, 'wide');
  const broadColumn = agentIndex % broadColumns;
  const broadRow = Math.floor(agentIndex / broadColumns);
  const broadZ = (broadColumn - (broadColumns - 1) / 2) * 0.72;
  const obstacleLane = Math.min(7, Math.floor((broadColumn * 8) / broadColumns));
  const fordLane = Math.min(4, Math.floor((broadColumn * 5) / broadColumns));
  switch (stage) {
    case 0:
      return { x: -8, z: 6.8 + (obstacleLane - 3.5) * 0.72 };
    case 1:
      return { x: 0, z: 6.8 + (obstacleLane - 3.5) * 0.72 };
    case 2:
      return { x: 3.8, z: (fordLane - 2) * 0.72 };
    case 3:
      return { x: 9, z: (fordLane - 2) * 0.72 };
    default:
      return { x: 24 - broadRow * 0.76, z: broadZ };
  }
}

interface RoutePoint {
  x: number;
  z: number;
}

function routePoints(lane: number, columns: number): RoutePoint[] {
  const laneZ = (lane - (columns - 1) / 2) * 0.9;
  return [
    { x: -18, z: laneZ },
    { x: -8, z: laneZ + 9 },
    { x: 0, z: laneZ + 9 * (3.8 / 11.8) },
    { x: 3.8, z: laneZ },
    { x: 9, z: laneZ },
    { x: 12, z: laneZ },
  ];
}

function routeLengths(lane: number, columns: number): number[] {
  const points = routePoints(lane, columns);
  const lengths = [0];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const point = points[index]!;
    lengths.push(lengths[index - 1]! + Math.hypot(point.x - previous.x, point.z - previous.z));
  }
  return lengths;
}

function routeLength(lane: number, columns: number): number {
  return routeLengths(lane, columns).at(-1)!;
}

function positionOnRoute(lane: number, columns: number, progress: number): RoutePoint {
  const points = routePoints(lane, columns);
  if (progress <= 0) return { x: points[0]!.x + progress, z: points[0]!.z };
  const lengths = routeLengths(lane, columns);
  for (let index = 1; index < points.length; index += 1) {
    if (progress > lengths[index]!) continue;
    const previous = points[index - 1]!;
    const point = points[index]!;
    const fraction = (progress - lengths[index - 1]!) / (lengths[index]! - lengths[index - 1]!);
    return {
      x: previous.x + (point.x - previous.x) * fraction,
      z: previous.z + (point.z - previous.z) * fraction,
    };
  }
  return { x: points.at(-1)!.x + progress - lengths.at(-1)!, z: points.at(-1)!.z };
}

function collectNeighbours(agents: readonly Agent[]): NeighbourResult {
  const cellSize = 1;
  const desiredSpacing = 0.7;
  const buckets = new Map<string, number[]>();
  const separationX = new Float64Array(agents.length);
  const separationZ = new Float64Array(agents.length);
  let overlapPairs = 0;
  let peakPenetration = 0;

  for (let index = 0; index < agents.length; index += 1) {
    const agent = agents[index]!;
    const key = `${Math.floor(agent.x / cellSize)},${Math.floor(agent.z / cellSize)}`;
    const bucket = buckets.get(key);
    if (bucket === undefined) buckets.set(key, [index]);
    else bucket.push(index);
  }

  for (let index = 0; index < agents.length; index += 1) {
    const agent = agents[index]!;
    const cellX = Math.floor(agent.x / cellSize);
    const cellZ = Math.floor(agent.z / cellSize);
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ += 1) {
        const bucket = buckets.get(`${cellX + offsetX},${cellZ + offsetZ}`);
        if (bucket === undefined) continue;
        for (const otherIndex of bucket) {
          if (otherIndex <= index) continue;
          const other = agents[otherIndex]!;
          let dx = agent.x - other.x;
          let dz = agent.z - other.z;
          let distance = Math.hypot(dx, dz);
          if (distance >= desiredSpacing) continue;
          const penetration = AGENT_RADIUS * 2 - distance;
          if (distance < 1e-8) {
            dx = (index + otherIndex) % 2 === 0 ? 1 : -1;
            dz = 0;
            distance = 1;
          }
          const strength = (desiredSpacing - distance) / desiredSpacing;
          const pushX = (dx / distance) * strength;
          const pushZ = (dz / distance) * strength;
          separationX[index]! += pushX;
          separationZ[index]! += pushZ;
          separationX[otherIndex]! -= pushX;
          separationZ[otherIndex]! -= pushZ;

          if (penetration > 0) {
            overlapPairs += 1;
            peakPenetration = Math.max(peakPenetration, penetration);
          }
        }
      }
    }
  }

  return { separationX, separationZ, overlapPairs, peakPenetration };
}

function percentile(sorted: readonly number[], proportion: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.ceil(proportion * sorted.length) - 1] ?? sorted[0]!;
}

function timingDistribution(samples: number[]): TimingDistribution {
  const sorted = [...samples].sort((a, b) => a - b);
  const totalMs = samples.reduce((sum, sample) => sum + sample, 0);
  return {
    sampleCount: samples.length,
    totalMs,
    meanMs: totalMs / samples.length,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.at(-1) ?? 0,
  };
}

/**
 * Record the ordered, exact floating-point agent state at every advancing tick.
 * Timing samples are excluded; the checksum is a same-build regression aid.
 */
function updateFingerprint(
  hash: ReturnType<typeof createHash>,
  buffer: Buffer,
  agents: readonly Agent[],
): void {
  let offset = 0;
  for (const agent of agents) {
    buffer.writeDoubleLE(agent.x, offset);
    buffer.writeDoubleLE(agent.z, offset + 8);
    buffer.writeDoubleLE(agent.speed, offset + 16);
    buffer.writeUInt8(agent.stage, offset + 24);
    buffer.writeUInt8(Number(agent.enteredFord), offset + 25);
    offset += 26;
  }
  hash.update(buffer);
}

export async function runFormationBenchmark(
  options: FormationBenchmarkOptions = {},
): Promise<FormationBenchmarkReport> {
  const config = validateOptions(options);
  const RAPIER = await initializeRapier();
  const agents = createAgents(config.agentCount, config.seed, config.layout);
  const shape = new RAPIER.Ball(AGENT_RADIUS);
  const hash = createHash('sha256');
  const hashBuffer = Buffer.allocUnsafe(agents.length * 26);
  hash.update(JSON.stringify(config));
  updateFingerprint(hash, hashBuffer, agents);
  const dt = 1 / config.tickRate;
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const timings: number[] = [];
  let shapeCasts = 0;
  let blockedCasts = 0;
  let staticIntersections = 0;
  let overlapPairTicks = 0;
  let peakOverlapPairs = 0;
  let peakPenetration = 0;
  let congestedTicks = 0;
  let currentCongestionStreak = 0;
  let longestCongestionStreak = 0;
  let recoveryTick: number | null = null;
  let recoveryCandidateTicks = 0;
  let hasCongested = false;
  let peakStalledFraction = 0;
  let stalledAgentsAtEnd = 0;
  const recoveryWindowTicks = Math.ceil(config.tickRate * 0.5);

  try {
    // Central obstacle: the shared route must pass around its +Z side.
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 1, 3.2).setTranslation(-5, 1, 0));
    // River banks leave a 4.4 m ford. They are physical blockers, not route metadata.
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.25, 1, 4.9).setTranslation(6.5, 1, -7.1));
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.25, 1, 4.9).setTranslation(6.5, 1, 7.1));
    // Populate Rapier's broad-phase index before querying the static scene.
    world.timestep = dt;
    world.step();

    function crossesObstacle(startX: number, z: number, distance: number): boolean {
      return (
        world.castShape(
          { x: startX, y: AGENT_Y, z },
          IDENTITY,
          { x: distance, y: 0, z: 0 },
          shape,
          0,
          1,
          true,
        ) !== null
      );
    }
    const fixtures = {
      centralObstacleBlocked: crossesObstacle(-9, 0, 9),
      northBankBlocked: crossesObstacle(4, 5, 5),
      southBankBlocked: crossesObstacle(4, -5, 5),
      fordClear: !crossesObstacle(4, 0, 5),
    };

    for (let tick = 0; tick < config.ticks; tick += 1) {
      const start = performance.now();
      const neighbours = collectNeighbours(agents);
      overlapPairTicks += neighbours.overlapPairs;
      peakOverlapPairs = Math.max(peakOverlapPairs, neighbours.overlapPairs);
      peakPenetration = Math.max(peakPenetration, neighbours.peakPenetration);
      const nextX = new Float64Array(agents.length);
      const nextZ = new Float64Array(agents.length);
      let movingAgents = 0;
      let stalledAgents = 0;

      if (config.layout === 'column') {
        const columns = formationColumns(agents.length, 'column');
        const laneLeaderProgress = new Float64Array(columns);
        laneLeaderProgress.fill(Number.POSITIVE_INFINITY);
        const movementOrder = agents
          .map((agent, index) => ({ index, progress: agent.routeProgress }))
          .sort((left, right) => right.progress - left.progress || left.index - right.index);

        for (const { index } of movementOrder) {
          const agent = agents[index]!;
          if (agent.stage >= 5) {
            nextX[index] = agent.x;
            nextZ[index] = agent.z;
            laneLeaderProgress[agent.lane] = agent.routeProgress;
            continue;
          }
          movingAgents += 1;
          const unconstrained = Math.min(
            agent.finishProgress,
            agent.routeProgress + agent.speed * dt,
          );
          const queued = Math.min(unconstrained, laneLeaderProgress[agent.lane]! - 0.86);
          const nextProgress = Math.max(agent.routeProgress, queued);
          const target = positionOnRoute(agent.lane, columns, nextProgress);
          let dx = target.x - agent.x;
          let dz = target.z - agent.z;
          shapeCasts += 1;
          const hit = world.castShape(
            { x: agent.x, y: AGENT_Y, z: agent.z },
            IDENTITY,
            { x: dx, y: 0, z: dz },
            shape,
            0.015,
            1,
            true,
          );
          let acceptedProgress = nextProgress;
          if (hit !== null) {
            blockedCasts += 1;
            const fraction = Math.max(0, hit.time_of_impact - 0.02);
            acceptedProgress =
              agent.routeProgress + (nextProgress - agent.routeProgress) * fraction;
            const accepted = positionOnRoute(agent.lane, columns, acceptedProgress);
            dx = accepted.x - agent.x;
            dz = accepted.z - agent.z;
          }
          agent.routeProgress = acceptedProgress;
          laneLeaderProgress[agent.lane] = acceptedProgress;
          nextX[index] = agent.x + dx;
          nextZ[index] = agent.z + dz;
          if (Math.hypot(dx, dz) / dt < 0.25) stalledAgents += 1;

          const lengths = routeLengths(agent.lane, columns);
          let stage = 0;
          for (let routeStage = 1; routeStage <= 4; routeStage += 1) {
            if (acceptedProgress >= lengths[routeStage]!) stage = routeStage;
          }
          if (acceptedProgress >= agent.finishProgress - 1e-9) stage = 5;
          agent.stage = stage;
          agent.maxStage = Math.max(agent.maxStage, stage);
        }
      } else
        for (let index = 0; index < agents.length; index += 1) {
          const agent = agents[index]!;
          if (agent.stage >= 5) {
            nextX[index] = agent.x;
            nextZ[index] = agent.z;
            continue;
          }

          const target = wideTargetFor(index, agents.length, agent.stage);
          let toTargetX = target.x - agent.x;
          let toTargetZ = target.z - agent.z;
          const targetDistance = Math.hypot(toTargetX, toTargetZ);
          if (targetDistance < 0.32) {
            agent.stage += 1;
            agent.maxStage = Math.max(agent.maxStage, agent.stage);
            if (agent.stage >= 5) {
              nextX[index] = agent.x;
              nextZ[index] = agent.z;
              continue;
            }
            const nextTarget = wideTargetFor(index, agents.length, agent.stage);
            toTargetX = nextTarget.x - agent.x;
            toTargetZ = nextTarget.z - agent.z;
          }

          const goalLength = Math.hypot(toTargetX, toTargetZ) || 1;
          const desiredSpeed = Math.min(agent.speed, goalLength * 4);
          let velocityX = (toTargetX / goalLength) * desiredSpeed;
          let velocityZ = (toTargetZ / goalLength) * desiredSpeed;
          velocityX += neighbours.separationX[index]! * 3;
          velocityZ += neighbours.separationZ[index]! * 3;
          const velocityLength = Math.hypot(velocityX, velocityZ) || 1;
          const limitedSpeed = Math.min(agent.speed, velocityLength);
          const dx = (velocityX / velocityLength) * limitedSpeed * dt;
          const dz = (velocityZ / velocityLength) * limitedSpeed * dt;

          shapeCasts += 1;
          const hit = world.castShape(
            { x: agent.x, y: AGENT_Y, z: agent.z },
            IDENTITY,
            { x: dx, y: 0, z: dz },
            shape,
            0.015,
            1,
            true,
          );
          let movementFraction = hit === null ? 1 : Math.max(0, hit.time_of_impact - 0.02);
          let resolvedX = dx * movementFraction;
          let resolvedZ = dz * movementFraction;
          if (hit !== null) {
            blockedCasts += 1;
            // If forward motion meets a bank, try each planar axis instead of
            // remaining wedged against the same surface.
            for (const [slideX, slideZ] of [
              [dx, 0],
              [0, dz],
            ] as const) {
              if (Math.hypot(slideX, slideZ) < 1e-8) continue;
              shapeCasts += 1;
              const slideHit = world.castShape(
                { x: agent.x, y: AGENT_Y, z: agent.z },
                IDENTITY,
                { x: slideX, y: 0, z: slideZ },
                shape,
                0.015,
                1,
                true,
              );
              if (slideHit !== null) blockedCasts += 1;
              movementFraction =
                slideHit === null ? 1 : Math.max(0, slideHit.time_of_impact - 0.02);
              const candidateX = slideX * movementFraction;
              const candidateZ = slideZ * movementFraction;
              if (Math.hypot(candidateX, candidateZ) > Math.hypot(resolvedX, resolvedZ)) {
                resolvedX = candidateX;
                resolvedZ = candidateZ;
              }
            }
          }
          nextX[index] = agent.x + resolvedX;
          nextZ[index] = agent.z + resolvedZ;
          movingAgents += 1;
          if (Math.hypot(resolvedX, resolvedZ) / dt < 0.25) stalledAgents += 1;
        }

      for (let index = 0; index < agents.length; index += 1) {
        const agent = agents[index]!;
        agent.x = nextX[index]!;
        agent.z = nextZ[index]!;
        if (
          agent.stage >= 3 &&
          agent.x >= 5.25 &&
          agent.x <= 7.75 &&
          Math.abs(agent.z) <= 2.2 - AGENT_RADIUS
        ) {
          agent.enteredFord = true;
        }
        if (world.intersectionWithShape({ x: agent.x, y: AGENT_Y, z: agent.z }, IDENTITY, shape)) {
          staticIntersections += 1;
        }
      }

      const stalledFraction = movingAgents === 0 ? 0 : stalledAgents / movingAgents;
      peakStalledFraction = Math.max(peakStalledFraction, stalledFraction);
      stalledAgentsAtEnd = stalledAgents;
      const congested = stalledFraction >= 0.2;
      if (congested) {
        hasCongested = true;
        congestedTicks += 1;
        currentCongestionStreak += 1;
        longestCongestionStreak = Math.max(longestCongestionStreak, currentCongestionStreak);
        recoveryCandidateTicks = 0;
        recoveryTick = null;
      } else {
        currentCongestionStreak = 0;
        if (hasCongested && recoveryTick === null && stalledFraction < 0.1) {
          recoveryCandidateTicks += 1;
          if (recoveryCandidateTicks >= recoveryWindowTicks) recoveryTick = tick;
        } else {
          recoveryCandidateTicks = 0;
        }
      }

      if (tick >= config.warmupTicks) timings.push(performance.now() - start);
      updateFingerprint(hash, hashBuffer, agents);
    }

    const finishedAgents = agents.filter((agent) => agent.stage >= 5).length;
    const clearedObstacle = agents.filter((agent) => agent.maxStage >= 2).length;
    const enteredFord = agents.filter((agent) => agent.enteredFord).length;
    const clearedFord = agents.filter((agent) => agent.enteredFord && agent.maxStage >= 4).length;
    const meanProgress = agents.reduce((sum, agent) => sum + agent.maxStage / 5, 0) / agents.length;
    const deterministicValues = [
      overlapPairTicks,
      peakOverlapPairs,
      peakPenetration,
      congestedTicks,
      longestCongestionStreak,
      recoveryTick ?? -1,
      shapeCasts,
      blockedCasts,
      staticIntersections,
    ];

    const finalOverlap = collectNeighbours(agents);
    hash.update(JSON.stringify(deterministicValues));
    return {
      config,
      simulationSeconds: config.ticks / config.tickRate,
      outcome: {
        finishedAgents,
        completionRate: finishedAgents / agents.length,
        meanProgress,
        clearedObstacle,
        enteredFord,
        clearedFord,
      },
      congestion: {
        congestedTicks,
        longestStreakTicks: longestCongestionStreak,
        recovered: recoveryTick !== null,
        recoveryTick,
        peakStalledFraction,
        stalledAgentsAtEnd,
      },
      overlap: {
        meanPairsPerTick: overlapPairTicks / config.ticks,
        peakPairs: peakOverlapPairs,
        peakPenetrationMeters: peakPenetration,
        finalPairs: finalOverlap.overlapPairs,
        finalPeakPenetrationMeters: finalOverlap.peakPenetration,
      },
      queries: { shapeCasts, blockedCasts, staticIntersections, fixtures },
      timing: timingDistribution(timings),
      fingerprint: hash.digest('hex'),
    };
  } finally {
    world.free();
  }
}

export async function runPhysicsBenchmark(
  options: PhysicsBenchmarkOptions = {},
): Promise<PhysicsBenchmarkReport> {
  const { repeats = 2, ...formationOptions } = options;
  if (!Number.isSafeInteger(repeats) || repeats < 2 || repeats > 10) {
    throw new RangeError('repeats must be a safe integer between 2 and 10');
  }

  const formationRuns: FormationBenchmarkReport[] = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    formationRuns.push(await runFormationBenchmark(formationOptions));
  }
  const fingerprints = formationRuns.map((run) => run.fingerprint);

  return {
    formatVersion: 1,
    engine: '@dimforge/rapier3d-compat@0.21.0',
    formation: formationRuns[0]!,
    projectile: await runProjectileSweep(),
    determinism: {
      repeats,
      consistent: fingerprints.every((value) => value === fingerprints[0]),
      fingerprints,
    },
  };
}
