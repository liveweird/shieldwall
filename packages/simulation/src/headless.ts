import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import {
  ContractError,
  parseHeadlessRun,
  type HeadlessRun,
  type ReplayTrace,
} from '../../contracts/src/index.js';
import {
  createChokepointScenario,
  createDemoScenario,
  createTacticalScenario,
} from './demoScenario.js';
import { MAX_HEADLESS_TICKS, replayTrace } from './replay.js';
import { BattleSession } from './session.js';

export function runHeadless(value: unknown): ReplayTrace {
  const input = parseHeadlessRun(value);
  if (input.finalTick > MAX_HEADLESS_TICKS) {
    throw new ContractError('invalid-payload', [
      `finalTick must be a nonnegative safe integer no greater than ${MAX_HEADLESS_TICKS}.`,
    ]);
  }
  let previousTick = 0;
  for (const item of input.commands ?? []) {
    if (
      item.receivedTick < previousTick ||
      item.receivedTick > input.finalTick ||
      item.receivedTick > MAX_HEADLESS_TICKS
    ) {
      throw new ContractError('invalid-payload', [
        'Command ticks must be nondecreasing and no greater than finalTick.',
      ]);
    }
    previousTick = item.receivedTick;
  }
  const session = new BattleSession(input.battleId, input.scenario);
  for (const item of input.commands ?? []) {
    session.advanceTicks(item.receivedTick - session.tick);
    session.submit(item.boundFactionId, item.command);
  }
  session.advanceTicks(input.finalTick - session.tick);
  return session.exportTrace();
}

function exampleRun(): HeadlessRun {
  const scenario = createDemoScenario();
  return {
    schemaVersion: 1,
    battleId: 'demo-battle',
    scenario,
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'demo-battle',
          commandId: 'demo-move',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: 0, z: 0 } },
        },
      },
      {
        receivedTick: 15,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'demo-battle',
          commandId: 'demo-hold',
          issuerFactionId: 'reed',
          groupId: 'reed-reserve',
          groupRevision: 1,
          order: { kind: 'hold' },
        },
      },
    ],
    finalTick: 60,
  };
}

function tacticalExampleRun(): HeadlessRun {
  return {
    schemaVersion: 1,
    battleId: 'tactical-battle',
    scenario: createTacticalScenario(),
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'tactical-battle',
          commandId: 'route-around-wall',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -7, z: -6 } },
        },
      },
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'tactical-battle',
          commandId: 'advance-reserve',
          issuerFactionId: 'reed',
          groupId: 'reed-reserve',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -5, z: 20 } },
        },
      },
    ],
    finalTick: 600,
  };
}

function chokepointExampleRun(): HeadlessRun {
  return {
    schemaVersion: 1,
    battleId: 'chokepoint-battle',
    scenario: createChokepointScenario(),
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'chokepoint-battle',
          commandId: 'move-through-chokepoint',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -7, z: -6 } },
        },
      },
    ],
    finalTick: 3_000,
  };
}

async function main(): Promise<void> {
  if (process.argv[2] === '--chokepoint') {
    process.stdout.write(`${JSON.stringify(runHeadless(chokepointExampleRun()))}\n`);
    return;
  }
  if (process.argv[2] === '--tactical') {
    process.stdout.write(`${JSON.stringify(runHeadless(tacticalExampleRun()))}\n`);
    return;
  }
  const replayMode = process.argv[2] === '--replay';
  const inputPath = replayMode ? process.argv[3] : process.argv[2];
  const inputText = inputPath === undefined ? await readStdin() : await readFile(inputPath, 'utf8');
  const input = inputText.trim() === '' && !replayMode ? exampleRun() : JSON.parse(inputText);
  const trace = replayMode ? replayTrace(input).exportTrace() : runHeadless(input);
  process.stdout.write(`${JSON.stringify(trace)}\n`);
}

async function readStdin(): Promise<string> {
  process.stdin.setEncoding('utf8');
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  return input;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    const body =
      error instanceof ContractError
        ? { error: { name: error.name, code: error.code, details: error.details } }
        : {
            error: {
              name: 'Error',
              message: error instanceof Error ? error.message : String(error),
            },
          };
    process.stderr.write(`${JSON.stringify(body)}\n`);
    process.exitCode = 1;
  });
}
