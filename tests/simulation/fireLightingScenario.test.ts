import { beforeAll, expect, it } from 'vitest';
import { parseFactionObservation, parseScenario } from '../../packages/contracts/src/index.js';
import {
  createFireLightingScenario,
  FIRE_LIGHTING_PRESETS,
} from '../../packages/simulation/src/fireLightingScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createStructureScenario } from '../../packages/simulation/src/structureScenario.js';

beforeAll(initializeRapier);

it('matches ambient presets on every input except the constant illuminance and scenario identifier', () => {
  const original = createStructureScenario('dry');
  const day = parseScenario(createFireLightingScenario());
  for (const preset of FIRE_LIGHTING_PRESETS) {
    const scenario = parseScenario(createFireLightingScenario(preset));
    expect(scenario.scenarioId).toBe(`timber-gate-lighting-${preset}`);
    expect(scenario.environment!.keyframes).toHaveLength(1);
    scenario.environment!.keyframes[0].forcing.illuminanceLux = 24_000;
    expect({ ...scenario, scenarioId: day.scenarioId }).toEqual(day);
  }
  expect(day.environment).toEqual(original.environment);
  expect(day.obstacles).toEqual(original.obstacles);
  expect(day.structures).toEqual(original.structures);
  expect(day.groups).toEqual(original.groups);
  expect(day.rulesetId).toBe(original.rulesetId);
  expect(createStructureScenario('dry').fire?.patches).toEqual([
    expect.objectContaining({
      patchId: 'gate-timber',
      positionMeters: { x: 2.15, z: -2.45 },
      ignitionTick: 45,
    }),
  ]);
  expect(createStructureScenario('wet').fire?.patches).toEqual([
    expect.objectContaining({
      initialMoistureFraction: 0.84,
      positionMeters: { x: 2.15, z: -2.45 },
      ignitionTick: 45,
    }),
  ]);
});

it.each([
  ['day', 24_000],
  ['dusk', 2],
  ['night', 0.015],
] as const)(
  'shows both fires near the crossing rank in %s and replays the burnout',
  (preset, illuminance) => {
    const scenario = createFireLightingScenario(preset);
    const battle = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
    try {
      const initial = battle.observe('reed');
      const flames = initial.fireEffects!.filter(({ kind }) => kind === 'flame');
      expect(parseFactionObservation(initial)).toEqual(initial);
      expect(initial.environment?.forcing.illuminanceLux).toBe(illuminance);
      expect(initial.structures?.[0]).toMatchObject({
        obstacle: { obstacleId: 'timber-gate' },
        status: 'burning',
      });
      expect(flames.map(({ positionMeters }) => positionMeters)).toEqual([
        { x: 2.15, y: 0, z: 2.45 },
        { x: -2.15, y: 0, z: 3.15 },
      ]);
      expect(battle.observe('hill').fireEffects?.filter(({ kind }) => kind === 'flame')).toEqual(
        [],
      );
      const overlappingWarriors = initial.ownEntities.filter((warrior) =>
        flames.every((flame) => {
          const distance = Math.hypot(
            warrior.positionMeters.x - flame.positionMeters.x,
            warrior.positionMeters.y + 1.2 - (flame.positionMeters.y + 0.6 * flame.heightMeters),
            warrior.positionMeters.z - flame.positionMeters.z,
          );
          return distance < flame.radiusMeters + 5.2 * flame.strengthFraction;
        }),
      );
      expect(overlappingWarriors.map(({ entityId }) => entityId)).toContain('reed-crossing-2');

      battle.advanceTicks(90);
      const smoldering = battle.observe('reed');
      expect(smoldering.fireEffects?.filter(({ kind }) => kind === 'flame')).toEqual([
        expect.objectContaining({ positionMeters: { x: 2.15, y: 0, z: 2.45 } }),
      ]);
      expect(
        smoldering.fireEffects?.some(
          ({ kind, positionMeters }) => kind === 'smoke' && positionMeters.x < 0,
        ),
      ).toBe(true);
      battle.advanceTicks(210);
      const opening = battle.observe('reed');
      expect(
        opening.fireEffects?.some(
          ({ kind, positionMeters }) => kind === 'smoke' && positionMeters.x < 0,
        ),
      ).toBe(false);
      expect(opening.structures?.[0]?.status).toBe('destroyed');

      const trace = battle.exportTrace();
      const replay = replayTrace(JSON.parse(JSON.stringify(trace)), createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        expect(replay.observe('reed')).toEqual(opening);
        expect(replay.observe('hill')).toEqual(battle.observe('hill'));
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  },
);
