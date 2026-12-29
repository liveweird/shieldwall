import type { Scenario } from '../../contracts/src/index.js';
import { createRaisedDeckScenario } from './raisedDeckScenario.js';
import { OVERLAP_RAMP_RULESET_ID } from './rulesets.js';

export const RAISED_DECK_RAMP_ID = 'raised-ramp';

/** Same starting positions and landing points as Raised Deck with a different connection shape. */
export function createRaisedDeckRampScenario(ramp = true): Scenario {
  const scenario = createRaisedDeckScenario();
  scenario.scenarioId = ramp ? 'raised-deck-ramp' : 'raised-deck-stair-control';
  scenario.rulesetId = OVERLAP_RAMP_RULESET_ID;
  if (ramp) {
    const connection = scenario.walkableStructure!.stairs[0];
    delete connection.stepCount;
    connection.connectionId = RAISED_DECK_RAMP_ID;
    connection.surfaceKind = 'ramp';
  }
  return scenario;
}
