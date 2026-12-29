import { expect, it } from 'vitest';
import { ContractError, parseScenario } from '../../packages/contracts/src/index.js';
import {
  createFrankishArchersScenario,
  createFrankishEstateScenario,
} from '../../packages/simulation/src/frankishEstateScenario.js';

it('accepts both Frankish archer doctrines with the same authored estate', () => {
  const support = createFrankishArchersScenario();
  const shared = createFrankishArchersScenario('shared');
  expect(parseScenario(support)).toEqual(support);
  expect(parseScenario(shared)).toEqual(shared);
  expect(support.skirmish?.aiDoctrine).toBe('bow-support');
  expect(shared.skirmish?.aiDoctrine).toBeUndefined();
  expect(support.scenarioId).toBe('frankish-estate');
  expect(support.terrain).toEqual(createFrankishEstateScenario().terrain);
});

it('keeps new bow profiles and doctrine out of earlier rulesets', () => {
  const support = createFrankishArchersScenario();
  const old = createFrankishEstateScenario();
  expect(parseScenario(old)).toEqual(old);
  expect(() => parseScenario({ ...old, skirmish: support.skirmish })).toThrow(ContractError);
  expect(() => parseScenario({ ...support, rulesetId: old.rulesetId })).toThrow(ContractError);
  expect(() => parseScenario({ ...support, rulesetId: 'm4-cover-routing-v1' })).toThrow(
    ContractError,
  );
  expect(() =>
    parseScenario({
      ...support,
      entities: support.entities.map((entity) => ({
        ...entity,
        equipment: {
          ...entity.equipment,
          ranged: entity.equipment?.ranged
            ? { ...entity.equipment.ranged, bowProfileId: 'norse-yew-bow' }
            : undefined,
        },
      })),
    }),
  ).toThrow(ContractError);
});
