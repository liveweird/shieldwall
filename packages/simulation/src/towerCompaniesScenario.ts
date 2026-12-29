import type { Scenario } from '../../contracts/src/index.js';
import { TOWER_COMPANIES_RULESET_ID } from './rulesets.js';
import { createTowerScenario } from './towerScenario.js';

export function createTowerCompaniesScenario(): Scenario {
  const scenario = createTowerScenario();
  scenario.scenarioId = 'watchtower-companies';
  scenario.rulesetId = TOWER_COMPANIES_RULESET_ID;
  for (const entity of [...scenario.entities]) {
    entity.leadershipExpertise = 0.75;
    entity.condition!.morale = 1;
    const second = structuredClone(entity);
    second.entityId = `${entity.entityId}-wing`;
    second.leadershipExpertise = 0.3;
    second.positionMeters = { ...entity.positionMeters, x: entity.positionMeters.x - 0.9 };
    const group = scenario.groups.find(({ groupId }) => groupId === entity.entityId)!;
    group.memberIds.push(second.entityId);
    scenario.entities.push(second);
    scenario.surfaceAssignments!.push({
      ...scenario.surfaceAssignments!.find(({ entityId }) => entityId === entity.entityId)!,
      entityId: second.entityId,
    });
  }
  return scenario;
}
