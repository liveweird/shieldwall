import type {
  ArenaBoundsMeters,
  CampaignChapterId,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { createSkirmishScenario } from '../../packages/simulation/src/demoScenario.js';
import { createFordScenario } from '../../packages/simulation/src/terrainScenario.js';

export const REED_MARCH_CAMPAIGN_ID = 'l07-reed-march-v1' as const;
export const CAMPAIGN_CHAPTER_IDS = ['meadow', 'cliff-hamlet', 'reedwater-ford'] as const;
export type { CampaignChapterId };
export type CampaignArena = 'skirmish' | 'cliff-hamlet' | 'ford';

export interface CampaignChapterManifest {
  readonly chapterId: CampaignChapterId;
  readonly title: string;
  readonly brief: string;
  readonly arena: CampaignArena;
  readonly scenarioId: string;
  readonly rulesetId: string;
  readonly observationRulesetId: string | undefined;
  readonly playerFactionId: 'reed';
  readonly timeLimitTicks: number;
  readonly arenaBoundsMeters: ArenaBoundsMeters;
  readonly createScenario: () => Scenario;
}

function chapter(
  chapterId: CampaignChapterId,
  title: string,
  brief: string,
  arena: CampaignArena,
  createScenario: () => Scenario,
): CampaignChapterManifest {
  const sample = createScenario();
  return Object.freeze({
    chapterId,
    title,
    brief,
    arena,
    scenarioId: sample.scenarioId,
    rulesetId: sample.rulesetId,
    observationRulesetId: chapterId === 'meadow' ? undefined : sample.rulesetId,
    playerFactionId: 'reed',
    timeLimitTicks: sample.skirmish!.timeLimitTicks,
    arenaBoundsMeters: Object.freeze({ ...sample.arenaBoundsMeters }),
    createScenario,
  });
}

export const CAMPAIGN_MANIFEST: readonly CampaignChapterManifest[] = Object.freeze([
  chapter(
    'meadow',
    'The Meadow',
    'Break Hill’s field force before it can choose the next ground.',
    'skirmish',
    () => createSkirmishScenario(12),
  ),
  chapter(
    'cliff-hamlet',
    'Cliff Hamlet',
    'Press the victory uphill and take the defended settlement.',
    'cliff-hamlet',
    () => createCliffHamletScenario(),
  ),
  chapter(
    'reedwater-ford',
    'Reedwater Ford',
    'Recover at the ford after the meadow setback and hold the crossing.',
    'ford',
    () => createFordScenario(),
  ),
]);

const CHAPTERS = new Map(CAMPAIGN_MANIFEST.map((entry) => [entry.chapterId, entry]));

export function campaignChapter(chapterId: CampaignChapterId): CampaignChapterManifest {
  return CHAPTERS.get(chapterId)!;
}

export function createCampaignScenario(chapterId: CampaignChapterId): Scenario {
  return campaignChapter(chapterId).createScenario();
}

export function campaignBattleHref(
  chapterId: CampaignChapterId,
  runId: string,
  attemptId: string,
  renderer?: 'webgl',
): string {
  const params = new URLSearchParams();
  params.set('mode', 'command');
  params.set('arena', campaignChapter(chapterId).arena);
  params.set('campaignRun', runId);
  params.set('campaignAttempt', attemptId);
  if (renderer) params.set('renderer', renderer);
  return `?${params.toString()}`;
}
