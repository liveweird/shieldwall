import { describe, expect, it } from 'vitest';
import { ContractError, parseCampaignSave } from '../../packages/contracts/src/index.js';

const initial = {
  schemaVersion: 1,
  campaignId: 'l07-reed-march-v1',
  runId: 'march-run-1',
  revision: 1,
  results: [],
};
const meadowVictory = {
  chapterId: 'meadow',
  battleId: 'meadow-battle-1',
  outcome: {
    status: 'victory',
    winnerFactionId: 'reed',
    reason: 'opponent-broken',
    timeLimitTick: 7_200,
    resolvedTick: 6_808,
  },
};

describe('campaign save contracts', () => {
  it('accepts an empty run plus a bounded result and active chapter checkpoint', () => {
    expect(parseCampaignSave(initial)).toEqual(initial);
    expect(() => parseCampaignSave({ ...initial, revision: 0 })).toThrow(ContractError);
    const running = {
      ...initial,
      revision: 5,
      results: [meadowVictory],
      attempt: {
        attemptId: 'hamlet-attempt-1',
        battleId: 'hamlet-battle-1',
        chapterId: 'cliff-hamlet',
        status: 'running',
      },
    };
    expect(parseCampaignSave(running)).toEqual(running);
    expect(() => parseCampaignSave({ ...running, results: Array(3).fill(meadowVictory) })).toThrow(
      ContractError,
    );
    expect(() =>
      parseCampaignSave({ ...running, attempt: { ...running.attempt, status: 'completed' } }),
    ).toThrow(ContractError);
  });

  it('limits journal records to terminal outcomes and omits simulation snapshots from saves', () => {
    const draw = {
      ...meadowVictory,
      outcome: {
        status: 'draw',
        reason: 'time-limit',
        timeLimitTick: 7_200,
        resolvedTick: 7_200,
      },
    };
    expect(parseCampaignSave({ ...initial, results: [draw] }).results).toEqual([draw]);
    expect(() =>
      parseCampaignSave({
        ...initial,
        results: [{ ...meadowVictory, outcome: { status: 'ongoing', timeLimitTick: 7_200 } }],
      }),
    ).toThrow(ContractError);
    expect(() => parseCampaignSave({ ...initial, currentBattle: {} })).toThrow(ContractError);
    expect(() => parseCampaignSave({ ...initial, campaignId: 'future-campaign' })).toThrow(
      ContractError,
    );
    expect(() => parseCampaignSave({ ...initial, schemaVersion: 2 })).toThrow(
      expect.objectContaining({ code: 'unsupported-version' }),
    );
  });
});
