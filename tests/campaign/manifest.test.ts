import { describe, expect, it } from 'vitest';
import { createSkirmishScenario } from '../../packages/simulation/src/demoScenario.js';
import {
  CAMPAIGN_CHAPTER_IDS,
  CAMPAIGN_MANIFEST,
  campaignBattleHref,
  campaignChapter,
  createCampaignScenario,
} from '../../src/campaign/manifest.js';

describe('Reed March manifest', () => {
  it('publishes the three canonical chapters and untouched Meadow fixture', () => {
    expect(CAMPAIGN_MANIFEST.map(({ chapterId }) => chapterId)).toEqual(CAMPAIGN_CHAPTER_IDS);
    expect(createCampaignScenario('meadow')).toEqual(createSkirmishScenario(12));
    expect(campaignChapter('meadow')).toMatchObject({
      arena: 'skirmish',
      scenarioId: 'skirmish-12v12',
      playerFactionId: 'reed',
      observationRulesetId: undefined,
    });
    expect(campaignChapter('cliff-hamlet').arena).toBe('cliff-hamlet');
    expect(campaignChapter('reedwater-ford').arena).toBe('ford');
  });

  it('returns a fresh authored scenario for every chapter launch', () => {
    const first = createCampaignScenario('cliff-hamlet');
    const second = createCampaignScenario('cliff-hamlet');
    first.entities[0].positionMeters.x += 10;
    expect(second).toEqual(createCampaignScenario('cliff-hamlet'));
    expect(first).not.toEqual(second);
  });

  it('builds canonical command URLs with optional WebGL selection', () => {
    expect(campaignBattleHref('reedwater-ford', 'run-1', 'attempt-1')).toBe(
      '?mode=command&arena=ford&campaignRun=run-1&campaignAttempt=attempt-1',
    );
    expect(campaignBattleHref('cliff-hamlet', 'run-1', 'attempt-2', 'webgl')).toBe(
      '?mode=command&arena=cliff-hamlet&campaignRun=run-1&campaignAttempt=attempt-2&renderer=webgl',
    );
  });
});
