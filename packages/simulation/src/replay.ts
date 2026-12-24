import { isDeepStrictEqual } from 'node:util';

import { ContractError, parseReplayTrace, type ReplayTrace } from '../../contracts/src/index.js';
import {
  BattleSession,
  LEGACY_SESSION_BUILD,
  supportsSkirmishRuleset,
  sessionBuildForRuleset,
} from './session.js';
import type { StaticSpatialFactory } from './spatial.js';

export const MAX_HEADLESS_TICKS = 1_000_000;

export function replayTrace(value: unknown, spatialFactory?: StaticSpatialFactory): BattleSession {
  const trace = parseReplayTrace(value);
  validateTraceSemantics(trace);
  const session = new BattleSession(trace.battleId, trace.initialScenario, spatialFactory);
  try {
    for (const item of trace.commands) {
      if (item.receivedTick < session.tick) {
        throw new ContractError('invalid-payload', [
          'Trace commands are not ordered by receivedTick.',
        ]);
      }
      session.advanceTicks(item.receivedTick - session.tick);
      if (item.origin !== 'ai') session.submit(item.boundFactionId, item.command);
    }
    if (trace.finalTick < session.tick) {
      throw new ContractError('invalid-payload', ['Trace finalTick precedes its command stream.']);
    }
    session.advanceTicks(trace.finalTick - session.tick);
    if (!isDeepStrictEqual(session.exportTrace(), trace)) {
      throw new ContractError('invalid-payload', [
        'Trace outcomes do not match deterministic replay.',
      ]);
    }
    return session;
  } catch (error) {
    session.dispose();
    throw error;
  }
}

function validateTraceSemantics(trace: ReplayTrace): void {
  const expectedBuild = sessionBuildForRuleset(trace.initialScenario.rulesetId);
  if (
    expectedBuild === undefined ||
    trace.build !== expectedBuild ||
    trace.rulesetId !== trace.initialScenario.rulesetId ||
    trace.seed !== trace.initialScenario.seed
  ) {
    throw new ContractError('invalid-payload', [
      'Trace metadata does not match the supported simulation or scenario.',
    ]);
  }
  const skirmish = supportsSkirmishRuleset(trace.rulesetId);
  if (
    skirmish !== (trace.aiDecisions !== undefined) ||
    (!skirmish && trace.commands.some((item) => item.origin !== undefined))
  ) {
    throw new ContractError('invalid-payload', [
      'Trace AI metadata does not match the supported ruleset.',
    ]);
  }
  const finalObservations = (trace as ReplayTrace & { finalObservations?: unknown })
    .finalObservations;
  if (
    (expectedBuild !== LEGACY_SESSION_BUILD && finalObservations === undefined) ||
    (expectedBuild === LEGACY_SESSION_BUILD && finalObservations !== undefined)
  ) {
    throw new ContractError('invalid-payload', [
      'Trace final observations do not match the supported ruleset.',
    ]);
  }
  if (trace.finalTick > MAX_HEADLESS_TICKS) {
    throw new ContractError('invalid-payload', [
      `Trace exceeds the ${MAX_HEADLESS_TICKS} tick safety limit.`,
    ]);
  }
  let previousTick = 0;
  for (const item of trace.commands) {
    if (item.receivedTick < previousTick || item.receivedTick > trace.finalTick) {
      throw new ContractError('invalid-payload', [
        'Trace command ticks must be ordered within finalTick.',
      ]);
    }
    previousTick = item.receivedTick;
  }
}
