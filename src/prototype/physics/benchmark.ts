#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

import { runPhysicsBenchmark } from './simulation.js';
import type { PhysicsBenchmarkOptions } from './types.js';

type NumericBenchmarkOption = Exclude<keyof PhysicsBenchmarkOptions, 'layout'>;

const numericArguments = new Map<string, NumericBenchmarkOption>([
  ['agents', 'agentCount'],
  ['repeats', 'repeats'],
  ['seed', 'seed'],
  ['tick-rate', 'tickRate'],
  ['ticks', 'ticks'],
  ['warmup-ticks', 'warmupTicks'],
]);

export function parseBenchmarkArguments(args: readonly string[]): PhysicsBenchmarkOptions {
  const options: PhysicsBenchmarkOptions = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === '--help') {
      throw new Error(
        'usage: tsx src/prototype/physics/benchmark.ts ' +
          '[--agents N] [--ticks N] [--tick-rate N] [--warmup-ticks N] ' +
          '[--seed N] [--repeats N] [--layout wide|column]',
      );
    }
    if (!argument.startsWith('--')) throw new Error(`unexpected argument: ${argument}`);

    const equals = argument.indexOf('=');
    const name = argument.slice(2, equals === -1 ? undefined : equals);
    if (name === 'layout') {
      const rawLayout = equals === -1 ? args[++index] : argument.slice(equals + 1);
      if (rawLayout !== 'wide' && rawLayout !== 'column') {
        throw new Error('--layout must be wide or column');
      }
      options.layout = rawLayout;
      continue;
    }
    const property = numericArguments.get(name);
    if (property === undefined) throw new Error(`unknown option: --${name}`);
    const rawValue = equals === -1 ? args[++index] : argument.slice(equals + 1);
    if (rawValue === undefined || rawValue.length === 0) {
      throw new Error(`missing value for --${name}`);
    }
    const value = Number(rawValue);
    if (!Number.isSafeInteger(value)) {
      throw new Error(`--${name} must be a safe integer`);
    }
    options[property] = value;
  }
  return options;
}

async function main(): Promise<void> {
  try {
    const options = parseBenchmarkArguments(process.argv.slice(2));
    const report = await runPhysicsBenchmark(options);
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${JSON.stringify({ error: message })}\n`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  await main();
}
