import { TICK_HZ, type Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import {
  MELEE_CADENCE_RULESET_ID,
  MELEE_CADENCE_V2_RULESET_ID,
  MELEE_CLEARANCE_RULESET_ID,
} from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const MELEE_CADENCE_VARIANTS = ['varied', 'fixed'] as const;
export type MeleeCadenceVariant = (typeof MELEE_CADENCE_VARIANTS)[number];
export const MELEE_CADENCE_LINE_ID = 'reed-cadence-line';

export function createMeleeCadenceScenario(
  variant: MeleeCadenceVariant = 'varied',
  files: 8 | 100 = 8,
  observeResolvedStrike = false,
): Scenario {
  const { factionIds, skirmish } = createPerceptionScenario();
  const halfWidth = Math.ceil(files / 2) + 6;
  const bounds = { minX: -halfWidth, maxX: halfWidth, minZ: -8, maxZ: 8 };
  const entities: Scenario['entities'] = [];
  const groups = factionIds.map((factionId) => {
    const reed = factionId === 'reed';
    const facingRadians = reed ? 0 : Math.PI;
    const memberIds = Array.from({ length: files }, (_, index) => {
      const entityId = `${factionId}-cadence-${String(index + 1).padStart(3, '0')}`;
      entities.push({
        entityId,
        factionId,
        speciesId: 'human',
        capabilities: ['group-movement'],
        positionMeters: { x: index - (files - 1) / 2, y: 0, z: reed ? -0.8 : 0.8 },
        facingRadians,
        equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
        leadershipExpertise: 0,
        condition: {
          stamina: 1,
          morale: 0.85,
          wounds: [],
          bloodLossFraction: 0,
          incapacitated: false,
        },
      });
      return entityId;
    });
    return {
      groupId: reed ? MELEE_CADENCE_LINE_ID : 'hill-cadence-line',
      factionId,
      memberIds,
      initialOrder: { kind: 'engage' as const },
      initialFormation: { filesPerRank: files, facingRadians, stance: 'shieldwall' as const },
      initialFormationSpacing: 'authored' as const,
    };
  });

  return {
    schemaVersion: 1,
    scenarioId: `melee-cadence-${variant}-${files * 2}`,
    rulesetId:
      variant === 'fixed'
        ? MELEE_CLEARANCE_RULESET_ID
        : observeResolvedStrike
          ? MELEE_CADENCE_V2_RULESET_ID
          : MELEE_CADENCE_RULESET_ID,
    tickHz: TICK_HZ,
    seed: 170_103,
    factionIds,
    arenaBoundsMeters: bounds,
    entities,
    groups,
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      bounds,
      halfWidth,
      8,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    skirmish: { ...skirmish!, aiFactionIds: [], timeLimitTicks: 1_200 },
  };
}
