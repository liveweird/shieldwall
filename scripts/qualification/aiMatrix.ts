import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import {
  parseSandboxConfiguration,
  type FactionObservation,
  type SandboxArenaId,
  type SandboxConfiguration,
  type TraceCommand,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { createSandboxScenario } from '../../packages/simulation/src/sandboxScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { qualificationOpening, qualificationSetupUrl } from './fixtures.js';

type Strategy = 'player-opening' | 'cpu-versus-cpu' | 'no-order-default';

interface MatrixCase {
  readonly id: string;
  readonly arenaId: SandboxArenaId;
  readonly seed: number;
  readonly strategy: Strategy;
}

const matrixCases: readonly MatrixCase[] = [
  { id: 'meadow-player', arenaId: 'open-meadow', seed: 724_601, strategy: 'player-opening' },
  {
    id: 'meadow-cpu',
    arenaId: 'open-meadow',
    seed: 724_601,
    strategy: 'cpu-versus-cpu',
  },
  {
    id: 'ford-player',
    arenaId: 'reedwater-ford',
    seed: 724_613,
    strategy: 'player-opening',
  },
  {
    id: 'ford-default',
    arenaId: 'reedwater-ford',
    seed: 724_613,
    strategy: 'no-order-default',
  },
  {
    id: 'gate-player',
    arenaId: 'timber-gate',
    seed: 724_631,
    strategy: 'player-opening',
  },
  {
    id: 'gate-cpu',
    arenaId: 'timber-gate',
    seed: 724_631,
    strategy: 'cpu-versus-cpu',
  },
];

function setupFor(matrixCase: MatrixCase, base: SandboxConfiguration): SandboxConfiguration {
  return parseSandboxConfiguration({
    ...base,
    name: `AI matrix ${matrixCase.id}`,
    arenaId: matrixCase.arenaId,
    conditions: 'daylight',
    seed: matrixCase.seed,
  });
}

function orderKind({ command }: TraceCommand): string {
  return command.order.kind === 'move' && command.order.style === 'withdraw'
    ? 'withdraw'
    : command.order.kind;
}

function commandCounts(commands: readonly TraceCommand[]) {
  const summarize = (items: readonly TraceCommand[]) => {
    const rejectionReasons = items.flatMap(({ outcome }) =>
      outcome.status === 'rejected' ? [outcome.reason] : [],
    );
    return {
      acceptedAtIngress: items.length - rejectionReasons.length,
      executed: items.filter(({ outcome }) => outcome.status === 'executed').length,
      failed: {
        cancelled: items.filter(({ outcome }) => outcome.status === 'cancelled').length,
        rejected: rejectionReasons.length,
        rejectionReasons: Object.fromEntries(
          [...new Set(rejectionReasons)]
            .sort()
            .map((reason) => [reason, rejectionReasons.filter((value) => value === reason).length]),
        ),
      },
      pendingAtFinish: items.filter(({ outcome }) => outcome.status === 'accepted').length,
    };
  };
  const byKind: Record<string, ReturnType<typeof summarize>> = {};
  for (const kind of [...new Set(commands.map(orderKind))].sort()) {
    byKind[kind] = summarize(commands.filter((command) => orderKind(command) === kind));
  }
  return { total: commands.length, ...summarize(commands), byKind };
}

function terminalForce(observation: FactionObservation) {
  const conscious = observation.ownEntities.filter(
    ({ condition }) => condition?.incapacitated !== true,
  );
  const morale = { steady: 0, shaken: 0, routing: 0, recovering: 0 };
  for (const entity of conscious) {
    const status = entity.moraleState?.status;
    if (status) morale[status] += 1;
  }
  return {
    factionId: observation.factionId,
    battleOutcome: observation.battleOutcome,
    total: observation.ownEntities.length,
    conscious: conscious.length,
    incapacitated: observation.ownEntities.length - conscious.length,
    morale,
    arrowsRemaining: observation.ownEntities.reduce(
      (sum, { ammunition }) => sum + (ammunition?.arrowsRemaining ?? 0),
      0,
    ),
  };
}

function runCase(matrixCase: MatrixCase, setup: SandboxConfiguration) {
  const scenario = createSandboxScenario(setup);
  if (matrixCase.strategy === 'cpu-versus-cpu') {
    scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
  }
  const battleId = `ai-matrix-${matrixCase.id}-${matrixCase.seed}`;
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  const openingAcceptance = [];
  try {
    if (matrixCase.strategy === 'player-opening') {
      for (const { groupId, order } of qualificationOpening) {
        const outcome = session.submit('reed', {
          schemaVersion: 1,
          battleId,
          commandId: `opening-${groupId}`,
          issuerFactionId: 'reed',
          groupId,
          groupRevision: 1,
          order,
        });
        openingAcceptance.push({ groupId, kind: order.kind, status: outcome.status });
        if (outcome.status !== 'accepted') {
          throw new Error(`${matrixCase.id} rejected the ${groupId} opening order.`);
        }
      }
    }

    const authoredLimitTick = scenario.skirmish!.timeLimitTicks;
    while (!session.battleFinished && session.tick < authoredLimitTick) {
      session.advanceTicks(1, true);
    }
    if (!session.battleFinished) {
      throw new Error(`${matrixCase.id} did not terminate by tick ${authoredLimitTick}.`);
    }

    const trace = session.exportTrace();
    const terminalObservations = trace.finalObservations;
    if (
      trace.finalTick > authoredLimitTick ||
      terminalObservations === undefined ||
      terminalObservations.length !== scenario.factionIds.length ||
      scenario.factionIds.some(
        (factionId) =>
          !terminalObservations.some((observation) => observation.factionId === factionId),
      ) ||
      terminalObservations.some(
        ({ battleOutcome }) => battleOutcome === undefined || battleOutcome.status === 'ongoing',
      )
    ) {
      throw new Error(`${matrixCase.id} did not export a terminal result within its limit.`);
    }
    const aiCommands = trace.commands.filter(({ origin }) => origin === 'ai');
    const playerCommands = trace.commands.filter(({ origin }) => origin !== 'ai');
    const aiByFaction = Object.fromEntries(
      [...new Set(aiCommands.map(({ boundFactionId }) => boundFactionId))]
        .sort()
        .map((factionId) => [
          factionId,
          commandCounts(aiCommands.filter(({ boundFactionId }) => boundFactionId === factionId)),
        ]),
    );
    const result = {
      id: matrixCase.id,
      arenaId: matrixCase.arenaId,
      conditions: setup.conditions,
      seed: matrixCase.seed,
      strategy: matrixCase.strategy,
      authoredLimitTick,
      finalTick: trace.finalTick,
      outcome: terminalObservations[0].battleOutcome,
      openingAcceptance,
      orders: {
        player: commandCounts(playerCommands),
        ai: { ...commandCounts(aiCommands), byFaction: aiByFaction },
      },
      terminalByFaction: terminalObservations.map(terminalForce),
      replay: 'exact' as const,
    };
    replayTrace(trace, createRapierSpatialQueries).dispose();
    return result;
  } finally {
    session.dispose();
  }
}

const { values } = parseArgs({ options: { case: { type: 'string' } } });
const selected =
  values.case === undefined ? matrixCases : matrixCases.filter(({ id }) => id === values.case);
if (selected.length === 0) {
  throw new Error(`Unknown case. Choose ${matrixCases.map(({ id }) => id).join(', ')}.`);
}

const baseSetup = parseSandboxConfiguration(
  JSON.parse(await readFile(qualificationSetupUrl, 'utf8')),
);
await initializeRapier();
const results = [];
for (const matrixCase of selected) {
  process.stderr.write(`Running and replaying ${matrixCase.id}\n`);
  results.push(runCase(matrixCase, setupFor(matrixCase, baseSetup)));
}
process.stdout.write(`${JSON.stringify({ results }, null, 2)}\n`);
