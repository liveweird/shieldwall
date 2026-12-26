import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, release } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  parseSandboxConfiguration,
  type CommandOrder,
  type SandboxArenaId,
  type SandboxConditions,
  type SandboxConfiguration,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { createSandboxScenario } from '../../packages/simulation/src/sandboxScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const cases: readonly {
  id: string;
  arenaId: SandboxArenaId;
  conditions: SandboxConditions;
}[] = [
  { id: 'meadow', arenaId: 'open-meadow', conditions: 'daylight' },
  { id: 'meadow-fog', arenaId: 'open-meadow', conditions: 'fog' },
  { id: 'ford', arenaId: 'reedwater-ford', conditions: 'daylight' },
  { id: 'ford-night', arenaId: 'reedwater-ford', conditions: 'moonlight' },
  { id: 'gate', arenaId: 'timber-gate', conditions: 'daylight' },
  { id: 'gate-wet', arenaId: 'timber-gate', conditions: 'heavy-rain' },
];

interface TickSample {
  tick: number;
  startMicros: number;
  endMicros: number;
  threadCpuMicroseconds?: number;
}

function monotonicMicros(): number {
  return Number(process.hrtime.bigint() / 1000n);
}

function timing(samples: readonly number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1];
  return {
    count: samples.length,
    meanMs: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maxMs: sorted.at(-1),
    aboveTickInterval: samples.filter((ms) => ms > 1000 / 30).length,
  };
}

function memory() {
  const { heapUsed, external, rss } = process.memoryUsage();
  return { heapUsed, external, rss };
}

function cpuMilliseconds({ user, system }: NodeJS.CpuUsage): number {
  return (user + system) / 1000;
}

async function qualify(
  id: string,
  setup: SandboxConfiguration,
  traceDirectory: string | undefined,
  tickSamplesDirectory: string | undefined,
  includeThreadCpu: boolean,
) {
  const scenario = createSandboxScenario(setup);
  const battleId = `qualification-${id}-${setup.seed}`;
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const tickMs: number[] = [];
  const observationMs: number[] = [];
  const tickThreadCpuMs: number[] = [];
  const observationThreadCpuMs: number[] = [];
  const tickSamples: TickSample[] | undefined = tickSamplesDirectory ? [] : undefined;
  const submissions = [
    { groupId: 'reed-spearmen', order: { kind: 'engage' } },
    { groupId: 'reed-axemen', order: { kind: 'engage' } },
    { groupId: 'reed-bowmen', order: { kind: 'shoot' } },
  ] as const satisfies readonly { groupId: string; order: CommandOrder }[];
  try {
    for (const { groupId, order } of submissions) {
      const outcome = session.submit('reed', {
        schemaVersion: 1,
        battleId,
        commandId: `opening-${groupId}`,
        issuerFactionId: 'reed',
        groupId,
        groupRevision: 1,
        order,
      });
      if (outcome.status !== 'accepted')
        throw new Error(`${id} rejected ${groupId} opening order.`);
    }
    const started = performance.now();
    const processCpuStart = includeThreadCpu ? process.cpuUsage() : undefined;
    let peakVisibleEnemies = 0;
    for (
      let tick = 0;
      tick < scenario.skirmish!.timeLimitTicks && !session.battleFinished;
      tick++
    ) {
      const beforeTick = performance.now();
      const beforeTickCpu = includeThreadCpu ? process.threadCpuUsage() : undefined;
      const tickSampleStartMicros = tickSamples ? monotonicMicros() : undefined;
      session.advanceTicks(1, true);
      const tickSampleEndMicros = tickSamples ? monotonicMicros() : undefined;
      const afterTick = performance.now();
      const tickCpu = beforeTickCpu ? process.threadCpuUsage(beforeTickCpu) : undefined;
      if (tickCpu) tickThreadCpuMs.push(cpuMilliseconds(tickCpu));
      if (tickSamples && tickSampleStartMicros !== undefined && tickSampleEndMicros !== undefined) {
        tickSamples.push({
          tick: session.tick,
          startMicros: tickSampleStartMicros,
          endMicros: tickSampleEndMicros,
          ...(tickCpu ? { threadCpuMicroseconds: tickCpu.user + tickCpu.system } : {}),
        });
      }
      const beforeObservation = tickSamples ? performance.now() : afterTick;
      const beforeObservationCpu = includeThreadCpu ? process.threadCpuUsage() : undefined;
      const observation = session.observe('reed');
      observationMs.push(performance.now() - beforeObservation);
      if (beforeObservationCpu) {
        observationThreadCpuMs.push(cpuMilliseconds(process.threadCpuUsage(beforeObservationCpu)));
      }
      tickMs.push(afterTick - beforeTick);
      peakVisibleEnemies = Math.max(
        peakVisibleEnemies,
        observation.enemyContacts.filter(({ visibility }) => visibility === 'visible').length,
      );
    }
    const durationMs = performance.now() - started;
    const processCpuMs = processCpuStart
      ? cpuMilliseconds(process.cpuUsage(processCpuStart))
      : undefined;
    if (!session.battleFinished) throw new Error(`${id} did not reach a battle outcome.`);

    const trace = session.exportTrace();
    const serialized = `${JSON.stringify(trace)}\n`;
    if (traceDirectory) await writeFile(join(traceDirectory, `${id}-trace.json`), serialized);
    if (tickSamplesDirectory && tickSamples) {
      const tickSamplesFile = {
        version: 1,
        fixtureId: id,
        tickHz: scenario.tickHz,
        rows: tickSamples,
      };
      await writeFile(
        join(tickSamplesDirectory, `${id}-tick-samples.json`),
        `${JSON.stringify(tickSamplesFile)}\n`,
      );
    }
    session.dispose();
    replayTrace(JSON.parse(serialized), createRapierSpatialQueries).dispose();
    return {
      id,
      setup,
      finalTick: trace.finalTick,
      outcome: trace.finalObservations?.[0]?.battleOutcome,
      durationMs,
      ticksPerSecond: (1000 * trace.finalTick) / durationMs,
      tickTiming: timing(tickMs),
      observationTiming: timing(observationMs),
      ...(includeThreadCpu
        ? {
            processCpuMs,
            tickThreadCpuTiming: timing(tickThreadCpuMs),
            observationThreadCpuTiming: timing(observationThreadCpuMs),
          }
        : {}),
      peakVisibleEnemies,
      retainedAiDecisions: trace.aiDecisions?.length ?? 0,
      executedAiOrders: trace.commands.filter(
        ({ origin, outcome }) => origin === 'ai' && outcome.status === 'executed',
      ).length,
      finalForces: trace.finalObservations?.map(({ factionId, ownEntities }) => ({
        factionId,
        troops: ownEntities.length,
        incapacitated: ownEntities.filter(({ condition }) => condition?.incapacitated).length,
        wounds: ownEntities.reduce(
          (sum, { condition }) => sum + (condition?.wounds.length ?? 0),
          0,
        ),
        remainingArrows: ownEntities.reduce(
          (sum, { ammunition }) => sum + (ammunition?.arrowsRemaining ?? 0),
          0,
        ),
      })),
      replay: 'exact',
    };
  } finally {
    session.dispose();
  }
}

const { values } = parseArgs({
  options: {
    case: { type: 'string' },
    'trace-dir': { type: 'string' },
    'tick-samples-dir': { type: 'string' },
    'thread-cpu': { type: 'boolean', default: false },
  },
});
const selected = values.case ? cases.filter(({ id }) => id === values.case) : cases;
if (selected.length === 0)
  throw new Error(`Unknown case. Choose ${cases.map(({ id }) => id).join(', ')}.`);
const traceDirectory = values['trace-dir'];
if (traceDirectory) await mkdir(traceDirectory, { recursive: true });
const tickSamplesDirectory = values['tick-samples-dir'];
if (tickSamplesDirectory) await mkdir(tickSamplesDirectory, { recursive: true });
const baseSetup = parseSandboxConfiguration(
  JSON.parse(
    await readFile(
      new URL('../../docs/development/benchmarks/m4-full-field-setup.json', import.meta.url),
      'utf8',
    ),
  ),
);
await initializeRapier();
global.gc?.();
const initialMemory = memory();
const results = [];
for (const fixture of selected) {
  process.stderr.write(`Measuring and replaying ${fixture.id}\n`);
  const result = await qualify(
    fixture.id,
    {
      ...baseSetup,
      ...(fixture.id === 'meadow' ? {} : { name: `Qualification ${fixture.id}` }),
      arenaId: fixture.arenaId,
      conditions: fixture.conditions,
    },
    traceDirectory,
    tickSamplesDirectory,
    values['thread-cpu'],
  );
  global.gc?.();
  results.push({ ...result, memoryAfterDisposal: memory() });
}
process.stdout.write(
  `${JSON.stringify(
    {
      node: process.version,
      platform: platform(),
      architecture: arch(),
      kernel: release(),
      cpu: cpus()[0]?.model,
      forcedGarbageCollection: typeof global.gc === 'function',
      initialMemory,
      results,
    },
    null,
    2,
  )}\n`,
);
