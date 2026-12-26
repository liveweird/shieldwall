import {
  parseSandboxConfiguration,
  type CommandOrder,
  type SandboxArenaId,
  type SandboxConditions,
  type SandboxConfiguration,
} from '../../packages/contracts/src/index.js';

export type QualificationFixtureId =
  'meadow' | 'meadow-fog' | 'ford' | 'ford-night' | 'gate' | 'gate-wet';

export interface QualificationFixture {
  readonly id: QualificationFixtureId;
  readonly arenaId: SandboxArenaId;
  readonly conditions: SandboxConditions;
  readonly expectedVisibleEnemies: number;
  readonly expectedFinalTick: 2371 | 3600;
  readonly expectedDrawReason: 'mutual-break' | 'time-limit';
}

export const qualificationFixtures: readonly QualificationFixture[] = [
  {
    id: 'meadow',
    arenaId: 'open-meadow',
    conditions: 'daylight',
    expectedVisibleEnemies: 100,
    expectedFinalTick: 2371,
    expectedDrawReason: 'mutual-break',
  },
  {
    id: 'meadow-fog',
    arenaId: 'open-meadow',
    conditions: 'fog',
    expectedVisibleEnemies: 0,
    expectedFinalTick: 3600,
    expectedDrawReason: 'time-limit',
  },
  {
    id: 'ford',
    arenaId: 'reedwater-ford',
    conditions: 'daylight',
    expectedVisibleEnemies: 96,
    expectedFinalTick: 3600,
    expectedDrawReason: 'time-limit',
  },
  {
    id: 'ford-night',
    arenaId: 'reedwater-ford',
    conditions: 'moonlight',
    expectedVisibleEnemies: 0,
    expectedFinalTick: 3600,
    expectedDrawReason: 'time-limit',
  },
  {
    id: 'gate',
    arenaId: 'timber-gate',
    conditions: 'daylight',
    expectedVisibleEnemies: 100,
    expectedFinalTick: 3600,
    expectedDrawReason: 'time-limit',
  },
  {
    id: 'gate-wet',
    arenaId: 'timber-gate',
    conditions: 'heavy-rain',
    expectedVisibleEnemies: 100,
    expectedFinalTick: 3600,
    expectedDrawReason: 'time-limit',
  },
];

export const defaultQualificationFixture = qualificationFixtures[0]!;
export const qualificationOpening = [
  { groupId: 'reed-spearmen', order: { kind: 'engage' } },
  { groupId: 'reed-axemen', order: { kind: 'engage' } },
  { groupId: 'reed-bowmen', order: { kind: 'shoot' } },
] as const satisfies readonly { groupId: string; order: CommandOrder }[];

export const qualificationSetupUrl = new URL(
  '../../docs/development/benchmarks/m4-full-field-setup.json',
  import.meta.url,
);

export function qualificationSetup(
  fixture: QualificationFixture,
  value: unknown,
): SandboxConfiguration {
  const base = parseSandboxConfiguration(value);
  return {
    ...base,
    ...(fixture.id === 'meadow' ? {} : { name: `Qualification ${fixture.id}` }),
    arenaId: fixture.arenaId,
    conditions: fixture.conditions,
  };
}
