import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseSandboxConfiguration,
  parseScenario,
  sandboxForceTotal,
  TICK_HZ,
  type SandboxConfiguration,
  type SandboxForce,
} from '../../packages/contracts/src/index.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  STRUCTURES_RULESET_ID,
  STRUCTURES_V3_RULESET_ID,
  WEATHER_RULESET_ID,
  WEATHER_V2_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import {
  createSandboxScenario,
  DEFAULT_SANDBOX_CONFIGURATION,
  SANDBOX_ARENAS,
  SANDBOX_CONDITIONS,
} from '../../packages/simulation/src/sandboxScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createStructureScenario } from '../../packages/simulation/src/structureScenario.js';

beforeAll(async () => initializeRapier());

function setup(): SandboxConfiguration {
  return structuredClone(DEFAULT_SANDBOX_CONFIGURATION);
}

const forceGenerator: fc.Arbitrary<SandboxForce> = fc
  .record({
    spears: fc.integer({ min: 0, max: 100 }),
    axes: fc.integer({ min: 0, max: 100 }),
    total: fc.integer({ min: 1, max: 100 }),
    leader: fc.constantFrom('retinue-leader', 'hersir', 'none'),
  })
  .map(({ spears, axes, total, leader }) => {
    const spearmen = Math.min(spears, total);
    const axemen = Math.min(axes, total - spearmen);
    return { spearmen, axemen, bowmen: total - spearmen - axemen, leader };
  });

describe('S20 portable sandbox configuration', () => {
  it('rejects unknown fields, versions, blank names and invalid roster totals', () => {
    expect(() => parseSandboxConfiguration({ ...setup(), schemaVersion: 2 })).toThrow(
      /schemaVersion 1/,
    );
    expect(() => parseSandboxConfiguration({ ...setup(), server: 'example' })).toThrow(
      /additional properties/,
    );
    expect(() => parseSandboxConfiguration({ ...setup(), name: '  ' })).toThrow(/\/name/);
    expect(() => parseSandboxConfiguration({ ...setup(), seed: '001' })).toThrow(/\/seed/);
    const invalid = setup();
    invalid.forces.reed = { spearmen: 0, axemen: 0, bowmen: 0, leader: 'none' };
    invalid.forces.hill = { spearmen: 100, axemen: 0, bowmen: 1, leader: 'hersir' };
    expect(() => parseSandboxConfiguration(invalid)).toThrow(
      /Reed.*current total is 0.*Hill.*current total is 101/,
    );
  });

  it('round-trips legal inputs and expands identical inputs to detached, deterministic scenarios', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4_294_967_295 }),
        fc.constantFrom(...SANDBOX_ARENAS.map(({ id }) => id)),
        fc.constantFrom(...SANDBOX_CONDITIONS.map(({ id }) => id)),
        fc.integer({ min: 60, max: 240 }),
        forceGenerator,
        forceGenerator,
        (seed, arenaId, conditions, timeLimitSeconds, reed, hill) => {
          const input = {
            ...setup(),
            seed,
            arenaId,
            conditions,
            timeLimitSeconds,
            forces: { reed, hill },
          };
          const imported = parseSandboxConfiguration(JSON.parse(JSON.stringify(input)));
          expect(imported).toEqual(input);
          const scenario = parseScenario(createSandboxScenario(imported));
          expect(scenario).toEqual(createSandboxScenario(input));
          expect(scenario.seed).toBe(seed);
          expect(scenario.skirmish).toMatchObject({
            aiFactionIds: ['hill'],
            timeLimitTicks: timeLimitSeconds * TICK_HZ,
          });
          for (const [factionId, force] of Object.entries(input.forces)) {
            const troops = scenario.entities.filter((entity) => entity.factionId === factionId);
            expect(troops).toHaveLength(sandboxForceTotal(force));
            expect(troops.filter(({ equipment }) => equipment?.ranged)).toHaveLength(force.bowmen);
            expect(
              troops.filter(({ leadershipRoleId }) => leadershipRoleId !== undefined),
            ).toHaveLength(force.leader === 'none' ? 0 : 1);
            expect(troops.every(({ positionMeters }) => Number.isFinite(positionMeters.y))).toBe(
              true,
            );
          }
          scenario.entities[0].equipment!.weaponProfileId = 'changed-after-build';
          expect(createSandboxScenario(input).entities[0].equipment!.weaponProfileId).not.toBe(
            'changed-after-build',
          );
        },
      ),
      { numRuns: 40, seed: 130_193 },
    );
  });

  it.each([
    { conditions: 'daylight', preset: 'dry' },
    { conditions: 'heavy-rain', preset: 'wet' },
  ] as const)(
    'selects screened archery only for new $preset Timber Gate sandbox battles',
    ({ conditions, preset }) => {
      const configuration = setup();
      configuration.arenaId = 'timber-gate';
      configuration.conditions = conditions;

      const authored = createStructureScenario(preset);
      const sandbox = createSandboxScenario(configuration);

      expect(authored.rulesetId).toBe(STRUCTURES_RULESET_ID);
      expect(sandbox).toMatchObject({
        rulesetId: STRUCTURES_V3_RULESET_ID,
        arenaBoundsMeters: authored.arenaBoundsMeters,
        terrain: authored.terrain,
        obstacles: authored.obstacles,
        structures: authored.structures,
        fire: authored.fire,
        skirmish: {
          breakGraceTicks: authored.skirmish?.breakGraceTicks,
        },
      });
    },
  );

  it.each([
    { arenaId: 'open-meadow', rulesetId: WEATHER_RULESET_ID },
    { arenaId: 'reedwater-ford', rulesetId: WEATHER_V2_RULESET_ID },
    { arenaId: 'timber-gate', rulesetId: STRUCTURES_V3_RULESET_ID },
  ] as const)('starts a full 100-versus-100 roster in $arenaId', ({ arenaId, rulesetId }) => {
    const configuration = setup();
    configuration.arenaId = arenaId;
    configuration.conditions = 'heavy-rain';
    configuration.forces.reed = { spearmen: 100, axemen: 0, bowmen: 0, leader: 'hersir' };
    configuration.forces.hill = {
      spearmen: 33,
      axemen: 33,
      bowmen: 34,
      leader: 'retinue-leader',
    };
    const scenario = createSandboxScenario(configuration);
    expect(scenario.rulesetId).toBe(rulesetId);
    const session = new BattleSession(
      'sandbox-capacity-test',
      scenario,
      createRapierSpatialQueries,
    );
    try {
      expect(session.observe('reed').ownEntities).toHaveLength(100);
      expect(session.observe('hill').ownEntities).toHaveLength(100);
      session.advanceTicks(1);
      expect(session.observe('reed').environment?.forcing.rainMillimetersPerHour).toBe(48);
      if (arenaId === 'timber-gate')
        expect(session.observe('reed').structures?.[0]?.status).toBe('intact');
    } finally {
      session.dispose();
    }
  });

  it.each([
    { arenaId: 'open-meadow', rulesetId: WEATHER_RULESET_ID },
    { arenaId: 'timber-gate', rulesetId: STRUCTURES_V3_RULESET_ID },
  ] as const)(
    'replays a custom seeded $arenaId battle using the normal observation-bound CPU',
    ({ arenaId, rulesetId }) => {
      const configuration = setup();
      configuration.arenaId = arenaId;
      configuration.seed = 420_301;
      const battleId = 'sandbox-replay-test';
      const session = new BattleSession(
        battleId,
        createSandboxScenario(configuration),
        createRapierSpatialQueries,
      );
      try {
        const observation = session.observe('reed');
        const bowmen = observation.ownGroups.find(({ groupId }) => groupId === 'reed-bowmen')!;
        expect(
          session.submit('reed', {
            schemaVersion: 1,
            battleId,
            commandId: 'shoot-at-visible-targets',
            issuerFactionId: 'reed',
            groupId: bowmen.groupId,
            groupRevision: bowmen.revision,
            order: { kind: 'shoot' },
          }).status,
        ).toBe('accepted');
        session.advanceTicks(600);
        const trace = session.exportTrace();
        expect(trace.rulesetId).toBe(rulesetId);
        expect(trace.initialScenario.rulesetId).toBe(rulesetId);
        expect(
          trace.commands.some(
            ({ origin, outcome }) => origin === 'ai' && outcome.status === 'executed',
          ),
        ).toBe(true);
        const reconstructed = replayTrace(
          JSON.parse(JSON.stringify(trace)),
          createRapierSpatialQueries,
        );
        try {
          expect(reconstructed.exportTrace()).toEqual(trace);
        } finally {
          reconstructed.dispose();
        }
      } finally {
        session.dispose();
      }
    },
    15_000,
  );
});
