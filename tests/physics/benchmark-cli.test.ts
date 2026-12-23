import { describe, expect, it } from 'vitest';

import { parseBenchmarkArguments } from '../../src/prototype/physics/benchmark.js';

describe('benchmark CLI arguments', () => {
  it('accepts both separated and equals-form numeric options', () => {
    expect(
      parseBenchmarkArguments([
        '--agents',
        '24',
        '--ticks=300',
        '--seed',
        '7',
        '--repeats=3',
      ]),
    ).toEqual({ agentCount: 24, ticks: 300, seed: 7, repeats: 3 });
  });

  it('rejects unknown and non-integer options', () => {
    expect(() => parseBenchmarkArguments(['--bogus=1'])).toThrow('unknown option');
    expect(() => parseBenchmarkArguments(['--ticks=2.5'])).toThrow('safe integer');
  });
});
