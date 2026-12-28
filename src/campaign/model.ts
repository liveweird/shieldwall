import {
  parseCampaignSave,
  parseFactionObservation,
  type CampaignAttempt,
  type CampaignChapterId,
  type CampaignResult,
  type CampaignSave,
  type FactionObservation,
  type TerminalBattleOutcome,
} from '../../packages/contracts/src/index.js';
import {
  campaignChapter,
  REED_MARCH_CAMPAIGN_ID,
  type CampaignChapterManifest,
} from './manifest.js';

export interface CampaignVersion {
  readonly runId: string;
  readonly revision: number;
}

export type CampaignProgress =
  | { readonly status: 'active'; readonly chapter: CampaignChapterManifest }
  | { readonly status: 'complete'; readonly results: readonly CampaignResult[] };

export class CampaignConflictError extends Error {
  readonly code = 'campaign-conflict';

  constructor(message: string) {
    super(message);
    this.name = 'CampaignConflictError';
  }
}

export class CampaignRecoveryError extends Error {
  readonly code = 'campaign-recovery';

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CampaignRecoveryError';
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function sameValue(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function nextChapter(results: readonly CampaignResult[]): CampaignChapterId | undefined {
  if (results.length === 0) return 'meadow';
  if (results.length === 2) return undefined;
  const outcome = results[0].outcome;
  return outcome.status === 'victory' && outcome.winnerFactionId === 'reed'
    ? 'cliff-hamlet'
    : 'reedwater-ford';
}

function outcomeSemanticError(outcome: TerminalBattleOutcome): string | undefined {
  if (
    outcome.status === 'victory' &&
    outcome.winnerFactionId !== 'reed' &&
    outcome.winnerFactionId !== 'hill'
  )
    return 'unknown winning faction';
  if (outcome.resolvedTick < 1) return 'terminal resolution at tick zero';
  if (outcome.resolvedTick > outcome.timeLimitTick) return 'resolution after the battle time limit';
  if (
    outcome.status === 'draw' &&
    outcome.reason === 'time-limit' &&
    outcome.resolvedTick !== outcome.timeLimitTick
  )
    return 'time-limit draw before the authored limit';
}

function validateOutcome(outcome: TerminalBattleOutcome): void {
  const error = outcomeSemanticError(outcome);
  if (error) throw new CampaignRecoveryError(`Campaign results contain ${error}.`);
}

export function validateCampaignHistory(value: unknown): CampaignSave {
  let save: CampaignSave;
  try {
    save = parseCampaignSave(value);
  } catch (error) {
    throw new CampaignRecoveryError('The stored campaign save is malformed or incompatible.', {
      cause: error,
    });
  }
  if (save.campaignId !== REED_MARCH_CAMPAIGN_ID)
    throw new CampaignRecoveryError('The stored campaign belongs to an unsupported campaign.');
  if (save.revision < 1) throw new CampaignRecoveryError('Campaign revisions must begin at one.');
  const battleIds = new Set<string>();
  for (const [index, result] of save.results.entries()) {
    const expected = index === 0 ? 'meadow' : nextChapter(save.results.slice(0, index));
    if (result.chapterId !== expected)
      throw new CampaignRecoveryError('Campaign results do not follow the Reed March branches.');
    if (battleIds.has(result.battleId))
      throw new CampaignRecoveryError('Campaign results reuse a battle identifier.');
    battleIds.add(result.battleId);
    validateOutcome(result.outcome);
    if (result.outcome.timeLimitTick !== campaignChapter(result.chapterId).timeLimitTicks)
      throw new CampaignRecoveryError('A campaign result has the wrong battle time limit.');
  }
  const expectedChapter = nextChapter(save.results);
  if (save.attempt) {
    if (!expectedChapter || save.attempt.chapterId !== expectedChapter)
      throw new CampaignRecoveryError('The current attempt does not match campaign progression.');
    if (battleIds.has(save.attempt.battleId))
      throw new CampaignRecoveryError('The current attempt reuses a completed battle identifier.');
  }
  return clone(save);
}

export function campaignProgress(save: CampaignSave): CampaignProgress {
  const valid = validateCampaignHistory(save);
  const chapterId = nextChapter(valid.results);
  return chapterId
    ? { status: 'active', chapter: campaignChapter(chapterId) }
    : { status: 'complete', results: valid.results };
}

export function createNewRun(runId: string, revision = 1): CampaignSave {
  return validateCampaignHistory({
    schemaVersion: 1,
    campaignId: REED_MARCH_CAMPAIGN_ID,
    runId,
    revision,
    results: [],
  });
}

function assertVersion(save: CampaignSave, expected: CampaignVersion): void {
  if (save.runId !== expected.runId || save.revision !== expected.revision)
    throw new CampaignConflictError('Campaign state changed in another page or battle.');
}

export function beginAttempt(
  save: CampaignSave,
  expected: CampaignVersion,
  attemptId: string,
  battleId: string,
): CampaignSave {
  const current = validateCampaignHistory(save);
  assertVersion(current, expected);
  const progress = campaignProgress(current);
  if (progress.status === 'complete')
    throw new CampaignConflictError('The completed campaign cannot start another battle.');
  if (current.attempt?.status === 'ready')
    throw new CampaignConflictError('The current campaign attempt has not been claimed.');
  if (current.results.some((result) => result.battleId === battleId))
    throw new CampaignConflictError('The battle identifier has already been completed.');
  if (
    current.attempt &&
    (current.attempt.attemptId === attemptId || current.attempt.battleId === battleId)
  )
    throw new CampaignConflictError(
      'A restarted chapter requires fresh attempt and battle tokens.',
    );
  const attempt: CampaignAttempt = {
    attemptId,
    battleId,
    chapterId: progress.chapter.chapterId,
    status: 'ready',
  };
  return validateCampaignHistory({
    ...current,
    revision: current.revision + 1,
    attempt,
  });
}

export function claimReadyAttempt(
  save: CampaignSave,
  expected: CampaignVersion,
  attemptId: string,
): CampaignSave {
  const current = validateCampaignHistory(save);
  assertVersion(current, expected);
  if (current.attempt?.attemptId !== attemptId || current.attempt.status !== 'ready')
    throw new CampaignConflictError('Only the current ready attempt can be claimed.');
  return validateCampaignHistory({
    ...current,
    revision: current.revision + 1,
    attempt: { ...current.attempt, status: 'running' },
  });
}

function terminalObservation(value: unknown, attempt: CampaignAttempt): FactionObservation {
  const observation = parseFactionObservation(value);
  const chapter = campaignChapter(attempt.chapterId);
  const outcome = observation.battleOutcome;
  if (
    observation.battleId !== attempt.battleId ||
    observation.scenarioId !== chapter.scenarioId ||
    observation.rulesetId !== chapter.observationRulesetId ||
    observation.factionId !== chapter.playerFactionId ||
    !outcome ||
    outcome.status === 'ongoing' ||
    outcome.resolvedTick !== observation.tick ||
    outcome.timeLimitTick !== chapter.timeLimitTicks
  )
    throw new CampaignConflictError('The terminal observation does not match the claimed battle.');
  const semanticError = outcomeSemanticError(outcome);
  if (semanticError)
    throw new CampaignConflictError(`The terminal observation has ${semanticError}.`);
  return observation;
}

export function finishAttempt(
  save: CampaignSave,
  expected: CampaignVersion,
  attemptId: string,
  observationValue: unknown,
): CampaignSave {
  const current = validateCampaignHistory(save);
  if (current.runId !== expected.runId)
    throw new CampaignConflictError('The campaign run has been replaced.');
  const parsed = parseFactionObservation(observationValue);
  const duplicate = current.results.find((result) => result.battleId === parsed.battleId);
  if (duplicate) {
    const observation = terminalObservation(parsed, {
      attemptId,
      battleId: duplicate.battleId,
      chapterId: duplicate.chapterId,
      status: 'running',
    });
    if (
      observation.battleOutcome?.status !== 'ongoing' &&
      sameValue(duplicate.outcome, observation.battleOutcome)
    )
      return clone(current);
    throw new CampaignConflictError('A conflicting completion already exists for this battle.');
  }
  assertVersion(current, expected);
  if (current.attempt?.attemptId !== attemptId || current.attempt.status !== 'running')
    throw new CampaignConflictError('Only the current claimed attempt can complete.');
  const observation = terminalObservation(parsed, current.attempt);
  const result: CampaignResult = {
    chapterId: current.attempt.chapterId,
    battleId: current.attempt.battleId,
    outcome: clone(observation.battleOutcome as TerminalBattleOutcome),
  };
  return validateCampaignHistory({
    ...current,
    revision: current.revision + 1,
    results: [...current.results, result],
    attempt: undefined,
  });
}
