import { describe, expect, it } from 'vitest';
import type {
  CampaignChapterId,
  CampaignSave,
  FactionObservation,
  TerminalBattleOutcome,
} from '../../packages/contracts/src/index.js';
import {
  beginAttempt,
  campaignProgress,
  CampaignConflictError,
  CampaignRecoveryError,
  claimReadyAttempt,
  createNewRun,
  finishAttempt,
  validateCampaignHistory,
} from '../../src/campaign/model.js';
import { campaignChapter } from '../../src/campaign/manifest.js';

function version(save: CampaignSave) {
  return { runId: save.runId, revision: save.revision };
}

function terminal(
  chapterId: CampaignChapterId,
  battleId: string,
  outcome: TerminalBattleOutcome,
): FactionObservation {
  const chapter = campaignChapter(chapterId);
  return {
    schemaVersion: 1,
    battleId,
    scenarioId: chapter.scenarioId,
    ...(chapter.observationRulesetId ? { rulesetId: chapter.observationRulesetId } : {}),
    factionId: 'reed',
    tick: outcome.resolvedTick,
    tickHz: 30,
    ownEntities: [],
    ownGroups: [],
    enemyContacts: [],
    battleOutcome: outcome,
  };
}

function victory(
  chapterId: CampaignChapterId,
  winnerFactionId: 'reed' | 'hill',
  resolvedTick = 90,
): TerminalBattleOutcome {
  return {
    status: 'victory',
    winnerFactionId,
    reason: 'opponent-broken',
    resolvedTick,
    timeLimitTick: campaignChapter(chapterId).timeLimitTicks,
  };
}

function draw(chapterId: CampaignChapterId): TerminalBattleOutcome {
  return {
    status: 'draw',
    reason: 'time-limit',
    resolvedTick: campaignChapter(chapterId).timeLimitTicks,
    timeLimitTick: campaignChapter(chapterId).timeLimitTicks,
  };
}

function claimedMeadow(outcome: TerminalBattleOutcome, battleId = 'battle-meadow') {
  let save = createNewRun('run-one');
  save = beginAttempt(save, version(save), 'attempt-meadow', battleId);
  save = claimReadyAttempt(save, version(save), 'attempt-meadow');
  return {
    claimed: save,
    completed: finishAttempt(
      save,
      version(save),
      'attempt-meadow',
      terminal('meadow', battleId, outcome),
    ),
  };
}

describe('Reed March campaign progression', () => {
  it('accepts a meadow observation without rulesetId and branches a Reed win to Cliff Hamlet', () => {
    const { completed } = claimedMeadow(victory('meadow', 'reed'));
    expect(completed.results).toHaveLength(1);
    expect(campaignProgress(completed)).toMatchObject({
      status: 'active',
      chapter: { chapterId: 'cliff-hamlet' },
    });
  });

  it.each([
    ['Hill victory', victory('meadow', 'hill')],
    ['draw', draw('meadow')],
  ] as const)('branches a meadow %s to Reedwater Ford', (_label, outcome) => {
    const { completed } = claimedMeadow(outcome);
    expect(campaignProgress(completed)).toMatchObject({
      status: 'active',
      chapter: { chapterId: 'reedwater-ford' },
    });
  });

  it('ends after the terminal result of the branched second chapter', () => {
    let save = claimedMeadow(victory('meadow', 'reed')).completed;
    save = beginAttempt(save, version(save), 'attempt-cliff', 'battle-cliff');
    save = claimReadyAttempt(save, version(save), 'attempt-cliff');
    save = finishAttempt(
      save,
      version(save),
      'attempt-cliff',
      terminal('cliff-hamlet', 'battle-cliff', victory('cliff-hamlet', 'hill')),
    );
    expect(campaignProgress(save)).toMatchObject({ status: 'complete' });
    expect(save.results.map(({ chapterId }) => chapterId)).toEqual(['meadow', 'cliff-hamlet']);
  });

  it('claims a ready attempt once and replaces only a running attempt', () => {
    let save = createNewRun('run-claims');
    save = beginAttempt(save, version(save), 'attempt-one', 'battle-one');
    expect(() => beginAttempt(save, version(save), 'attempt-two', 'battle-two')).toThrow(
      CampaignConflictError,
    );
    save = claimReadyAttempt(save, version(save), 'attempt-one');
    expect(() => claimReadyAttempt(save, version(save), 'attempt-one')).toThrow(
      CampaignConflictError,
    );
    const replaced = beginAttempt(save, version(save), 'attempt-two', 'battle-two');
    expect(replaced.attempt).toMatchObject({ attemptId: 'attempt-two', status: 'ready' });
    expect(() =>
      finishAttempt(
        replaced,
        version(replaced),
        'attempt-one',
        terminal('meadow', 'battle-one', victory('meadow', 'reed')),
      ),
    ).toThrow(CampaignConflictError);
    expect(() => beginAttempt(save, version(save), 'attempt-two', 'battle-one')).toThrow(
      CampaignConflictError,
    );
  });

  it('preserves an identical duplicate completion but fences stale and conflicting updates', () => {
    const outcome = victory('meadow', 'reed');
    const { claimed, completed } = claimedMeadow(outcome);
    const observation = terminal('meadow', 'battle-meadow', outcome);
    expect(finishAttempt(claimed, version(claimed), 'attempt-meadow', observation)).toEqual(
      completed,
    );
    expect(finishAttempt(completed, version(claimed), 'attempt-meadow', observation)).toEqual(
      completed,
    );
    const reordered = {
      ...observation,
      battleOutcome: {
        reason: 'opponent-broken' as const,
        winnerFactionId: 'reed',
        resolvedTick: 90,
        timeLimitTick: campaignChapter('meadow').timeLimitTicks,
        status: 'victory' as const,
      },
    };
    expect(finishAttempt(completed, version(claimed), 'attempt-meadow', reordered)).toEqual(
      completed,
    );
    expect(() =>
      finishAttempt(
        completed,
        version(claimed),
        'attempt-meadow',
        terminal('meadow', 'battle-meadow', victory('meadow', 'hill')),
      ),
    ).toThrow(CampaignConflictError);
  });

  it('rejects mismatched terminal identity, tick, ruleset, faction and authored limit', () => {
    const { claimed } = claimedMeadow(victory('meadow', 'reed'));
    const base = terminal('meadow', 'battle-meadow', victory('meadow', 'reed'));
    const mismatches: FactionObservation[] = [
      { ...base, battleId: 'other-battle' },
      { ...base, scenarioId: 'other-scene' },
      { ...base, rulesetId: 'm2-ai-skirmish-v1' },
      { ...base, factionId: 'hill' },
      { ...base, tick: base.tick + 1 },
      {
        ...base,
        battleOutcome: { ...base.battleOutcome!, timeLimitTick: base.tick + 1 },
      },
      {
        ...base,
        tick: 90,
        battleOutcome: {
          status: 'draw',
          reason: 'time-limit',
          resolvedTick: 90,
          timeLimitTick: campaignChapter('meadow').timeLimitTicks,
        },
      },
    ];
    for (const mismatch of mismatches)
      expect(() => finishAttempt(claimed, version(claimed), 'attempt-meadow', mismatch)).toThrow(
        CampaignConflictError,
      );
  });

  it('rejects semantically invalid stored histories after contract parsing', () => {
    const invalid = {
      ...createNewRun('run-invalid'),
      revision: 2,
      results: [
        {
          chapterId: 'cliff-hamlet',
          battleId: 'wrong-first-battle',
          outcome: victory('cliff-hamlet', 'reed'),
        },
      ],
    };
    expect(() => validateCampaignHistory(invalid)).toThrow(CampaignRecoveryError);
    expect(() =>
      validateCampaignHistory({
        ...createNewRun('run-zero-tick'),
        revision: 2,
        results: [
          {
            chapterId: 'meadow',
            battleId: 'zero-tick-battle',
            outcome: victory('meadow', 'reed', 0),
          },
        ],
      }),
    ).toThrow(CampaignRecoveryError);
  });
});
