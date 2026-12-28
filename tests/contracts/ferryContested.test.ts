import { describe, expect, it } from 'vitest';
import { ContractError, parseScenario } from '../../packages/contracts/src/index.js';
import { createFerryContestedScenario } from '../../packages/simulation/src/ferryContestedScenario.js';
import { createFerryRescueScenario } from '../../packages/simulation/src/ferryRescueScenario.js';

describe('contested ferry contracts', () => {
  it('requires explicit shuttle and relief group assignments', () => {
    const scenario = createFerryContestedScenario();
    expect(parseScenario(scenario)).toEqual(scenario);

    expect(() => parseScenario({ ...scenario, ferryContested: undefined })).toThrow(ContractError);
    expect(() =>
      parseScenario({
        ...scenario,
        ferryContested: { shuttleGroupId: scenario.ferryContested!.shuttleGroupId },
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseScenario({
        ...scenario,
        ferryContested: {
          ...scenario.ferryContested!,
          unexpectedAssignment: 'reed-bank-guard',
        },
      }),
    ).toThrow(ContractError);
  });

  it('keeps contested assignments out of the qualified rescue ruleset', () => {
    const rescue = createFerryRescueScenario();
    expect(parseScenario(rescue)).toEqual(rescue);
    expect(() =>
      parseScenario({
        ...rescue,
        ferryContested: {
          shuttleGroupId: rescue.groups[0].groupId,
          reliefGroupId: rescue.groups.at(-1)!.groupId,
        },
      }),
    ).toThrow(ContractError);
  });

  it('retains the two-vessel rescue boundary for the contested ruleset', () => {
    const scenario = createFerryContestedScenario();
    expect(() =>
      parseScenario({
        ...scenario,
        waterTransport: { ...scenario.waterTransport!, rescue: undefined },
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseScenario({
        ...scenario,
        waterTransport: {
          ...scenario.waterTransport!,
          vessels: scenario.waterTransport!.vessels.slice(0, 1),
        },
      }),
    ).toThrow(ContractError);
  });
});
