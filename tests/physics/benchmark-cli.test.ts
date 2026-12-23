import { describe, expect, it } from 'vitest';

import { parseBenchmarkArguments } from '../../src/prototype/physics/benchmark.js';

describe('benchmark CLI arguments', () => {
  it('accepts numeric options and an explicit fixture layout', () => {
    expect(
      parseBenchmarkArguments([
        '--agents',
        '24',
        '--ticks=300',
        '--seed',
        '7',
        '--repeats=3',
        '--layout=column',
      ]),
    ).toEqual({ agentCount: 24, ticks: 300, seed: 7, repeats: 3, layout: 'column' });
  });

  it('rejects unknown and non-integer options', () => {
    expect(() => parseBenchmarkArguments(['--bogus=1'])).toThrow('unknown option');
    expect(() => parseBenchmarkArguments(['--ticks=2.5'])).toThrow('safe integer');
    expect(() => parseBenchmarkArguments(['--layout=dense'])).toThrow('wide or column');
  });
});
