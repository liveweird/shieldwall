import type { LivingEntity, Scenario } from '../../contracts/src/index.js';
import { createFreeAnimalScenario } from './animalScenario.js';
import { WAR_DOG_RULESET_ID } from './rulesets.js';

export const WAR_DOG_LAYOUTS = ['open', 'screened'] as const;
export type WarDogLayout = (typeof WAR_DOG_LAYOUTS)[number];
export const WAR_DOG_HANDLER_ID = 'reed-handler-1';
export const WAR_DOG_ID = 'reed-war-dog-1';
export const WAR_DOG_GROUP_ID = 'reed-handler';
export const WAR_DOG_OPPONENT_ID = 'hill-foot-1';
export const WAR_DOG_OPPONENT_GROUP_ID = 'hill-foot';

/** Match the same handler, dog and foot opponent with and without a sight screen. */
export function createWarDogScenario(layout: WarDogLayout = 'open'): Scenario {
  const source = createFreeAnimalScenario();
  const handler: LivingEntity = {
    ...source.entities[0],
    entityId: WAR_DOG_HANDLER_ID,
    capabilities: ['group-movement', 'handle-war-dog'],
    positionMeters: { x: 0, y: 0, z: 5 },
    facingRadians: Math.PI,
    equipment: { weaponProfileId: 'norse-axe', shieldProfileId: 'norse-round-shield' },
  };
  delete handler.ammunition;
  const opponent: LivingEntity = {
    ...source.entities[1],
    entityId: WAR_DOG_OPPONENT_ID,
    positionMeters: { x: 0, y: 0, z: -2 },
    facingRadians: 0,
  };
  return {
    ...source,
    scenarioId: `war-dogs-${layout}`,
    rulesetId: WAR_DOG_RULESET_ID,
    seed: 91_027,
    obstacles:
      layout === 'open'
        ? []
        : [
            {
              obstacleId: 'war-dog-sight-screen',
              boundsMeters: { minX: -4, maxX: 4, minZ: -0.3, maxZ: 0.3 },
              heightMeters: 2.6,
            },
          ],
    entities: [handler, opponent],
    groups: [
      {
        factionId: 'reed',
        groupId: WAR_DOG_GROUP_ID,
        memberIds: [WAR_DOG_HANDLER_ID],
        initialOrder: { kind: 'hold' },
      },
      {
        factionId: 'hill',
        groupId: WAR_DOG_OPPONENT_GROUP_ID,
        memberIds: [WAR_DOG_OPPONENT_ID],
        initialOrder: { kind: 'hold' },
      },
    ],
    animals: [
      {
        entityId: WAR_DOG_ID,
        profileId: 'dog-v1',
        positionMeters: { x: 0, y: 0, z: 3.5 },
        facingRadians: Math.PI,
      },
    ],
    dogHandlers: [{ handlerEntityId: WAR_DOG_HANDLER_ID, dogEntityId: WAR_DOG_ID }],
  };
}
