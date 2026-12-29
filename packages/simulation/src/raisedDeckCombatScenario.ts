import type { LivingEntity, Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import {
  createRaisedDeckScenario,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
} from './raisedDeckScenario.js';
import { OVERLAP_COMBAT_RULESET_ID } from './rulesets.js';

export const RAISED_DECK_COMBAT_LAYOUTS = ['ground', 'deck', 'screened'] as const;
export type RaisedDeckCombatLayout = (typeof RAISED_DECK_COMBAT_LAYOUTS)[number];
export const RAISED_DECK_COMBAT_REED_ID = 'reed-deck-archer';
export const RAISED_DECK_COMBAT_HILL_ID = 'hill-deck-guard';

/** Match sight, projectile and melee trials above, below, or across the same slab. */
export function createRaisedDeckCombatScenario(layout: RaisedDeckCombatLayout = 'deck'): Scenario {
  const scenario = createRaisedDeckScenario();
  const templates = createPerceptionScenario().entities;
  const fighters = [
    { id: RAISED_DECK_COMBAT_REED_ID, factionId: 'reed', x: -1.7, y: layout === 'deck' ? 3 : 0 },
    { id: RAISED_DECK_COMBAT_HILL_ID, factionId: 'hill', x: 1.7, y: layout === 'ground' ? 0 : 3 },
  ];
  const entities = fighters.map(({ id, factionId, x, y }): LivingEntity => {
    const template = templates.find((entity) => entity.factionId === factionId)!;
    return {
      entityId: id,
      factionId,
      speciesId: template.speciesId,
      capabilities: [...template.capabilities],
      positionMeters: { x, y, z: 0 },
      facingRadians: factionId === 'reed' ? Math.PI / 2 : (Math.PI * 3) / 2,
      equipment: structuredClone(template.equipment!),
      ...(template.ammunition ? { ammunition: structuredClone(template.ammunition) } : {}),
      condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
    };
  });
  return {
    ...scenario,
    scenarioId: `raised-deck-combat-${layout}`,
    rulesetId: OVERLAP_COMBAT_RULESET_ID,
    entities,
    groups: entities.map(({ entityId, factionId }) => ({
      factionId,
      groupId: entityId,
      memberIds: [entityId],
    })),
    surfaceAssignments: entities.map(({ entityId, positionMeters }) => ({
      entityId,
      supportId: positionMeters.y === 0 ? RAISED_DECK_GROUND_ID : RAISED_DECK_PLATFORM_ID,
    })),
  };
}
