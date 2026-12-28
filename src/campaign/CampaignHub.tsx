import { useCallback, useEffect, useState } from 'react';
import type { CampaignSave } from '../../packages/contracts/src/index.js';
import { campaignBattleHref, campaignChapter } from './manifest.js';
import { campaignProgress, type CampaignVersion } from './model.js';
import { readCampaign, startAttempt, startNewRun } from './storage.js';
import './campaign.css';

type HubState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'ready'; save: CampaignSave }
  | { status: 'recovery'; reason: string };

function version(save: CampaignSave): CampaignVersion {
  return { runId: save.runId, revision: save.revision };
}

function resultLabel(save: CampaignSave, index: number): string {
  const result = save.results[index];
  if (!result) return '';
  if (result.outcome.status === 'draw') return 'Draw';
  return result.outcome.winnerFactionId === 'reed' ? 'Reed victory' : 'Hill victory';
}

function actionError(error: unknown): string {
  return error instanceof Error ? error.message : 'Campaign state could not be updated.';
}

export function CampaignHub() {
  const [state, setState] = useState<HubState>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadCampaign = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      setState(await readCampaign());
    } catch (failure) {
      setState({ status: 'recovery', reason: actionError(failure) });
    }
  }, []);

  useEffect(() => {
    let active = true;
    document.title = 'Shieldwall — Reed March';
    void readCampaign()
      .then((result) => {
        if (active) setState(result);
      })
      .catch((failure) => {
        if (active) setState({ status: 'recovery', reason: actionError(failure) });
      });
    return () => {
      active = false;
    };
  }, []);

  async function launchChapter() {
    if (busy || state.status === 'loading' || state.status === 'recovery') return;
    setBusy(true);
    setError('');
    try {
      let save: CampaignSave;
      if (state.status === 'empty') {
        save = await startNewRun(crypto.randomUUID(), null);
      } else {
        save = state.save;
      }
      const progress = campaignProgress(save);
      if (progress.status === 'complete') return;
      let attempt = save.attempt;
      if (attempt?.status === 'running' || !attempt) {
        save = await startAttempt(version(save), crypto.randomUUID(), crypto.randomUUID());
        attempt = save.attempt;
      }
      if (!attempt || attempt.status !== 'ready')
        throw new Error('The chapter attempt was not prepared for launch.');
      const renderer = new URLSearchParams(location.search).get('renderer');
      location.assign(
        campaignBattleHref(
          attempt.chapterId,
          save.runId,
          attempt.attemptId,
          renderer === 'webgl' ? 'webgl' : undefined,
        ),
      );
    } catch (failure) {
      setError(actionError(failure));
      try {
        setState(await readCampaign());
      } catch (readFailure) {
        setState({ status: 'recovery', reason: actionError(readFailure) });
      }
    } finally {
      setBusy(false);
    }
  }

  async function resetCompletedRun() {
    if (busy || state.status !== 'ready' || campaignProgress(state.save).status !== 'complete')
      return;
    setBusy(true);
    setError('');
    try {
      const save = await startNewRun(crypto.randomUUID(), version(state.save));
      setState({ status: 'ready', save });
    } catch (failure) {
      setError(actionError(failure));
      await loadCampaign();
    } finally {
      setBusy(false);
    }
  }

  const save = state.status === 'ready' ? state.save : null;
  const progress = save ? campaignProgress(save) : null;
  const chapter =
    progress?.status === 'active'
      ? progress.chapter
      : state.status === 'empty'
        ? campaignChapter('meadow')
        : null;
  const restarting = save?.attempt?.status === 'running';
  const finalResult = progress?.status === 'complete' ? progress.results.at(-1) : undefined;
  const finalChapter = finalResult ? campaignChapter(finalResult.chapterId) : undefined;
  const epilogue =
    finalResult?.outcome.status === 'draw'
      ? {
          title: 'The road remains contested',
          body: `${finalChapter?.title ?? 'The final field'} ended without a victor. Reed’s march pauses with neither force holding the last word.`,
        }
      : finalResult?.outcome.winnerFactionId === 'reed'
        ? {
            title: 'Reed carries the road',
            body: `Victory at ${finalChapter?.title ?? 'the final field'} secures the next stage of Reed’s march.`,
          }
        : {
            title: 'Hill checks the march',
            body: `Defeat at ${finalChapter?.title ?? 'the final field'} ends Reed’s advance, but the campaign remains recorded.`,
          };

  return (
    <main className="campaign-hub">
      <header className="campaign-hub__header">
        <div>
          <span className="campaign-hub__eyebrow">Shieldwall campaign</span>
          <h1>Reed March</h1>
          <p>Two battles decide which road Reed takes after the meadow.</p>
        </div>
        <nav aria-label="Application">
          <a href="/">Prototype preview</a>
          <a href="/?mode=command">Tactical sandbox</a>
        </nav>
      </header>

      {state.status === 'loading' ? (
        <section className="campaign-card" role="status">
          <h2>Opening the campaign journal…</h2>
        </section>
      ) : state.status === 'recovery' ? (
        <section className="campaign-card campaign-card--alert" role="alert">
          <span className="campaign-hub__eyebrow">Recovery required</span>
          <h2>Reed March could not be opened</h2>
          <p>{state.reason}</p>
          <p>The stored journal was left untouched. Return after restoring or clearing it.</p>
          <button type="button" onClick={() => void loadCampaign()}>
            Retry campaign storage
          </button>
        </section>
      ) : progress?.status === 'complete' ? (
        <section className="campaign-card campaign-card--epilogue">
          <span className="campaign-hub__eyebrow">Campaign complete</span>
          <h2>{epilogue.title}</h2>
          <p>{epilogue.body}</p>
          <details className="campaign-card__replay">
            <summary>Start a new march</summary>
            <p>Starting again replaces the completed journal in this browser.</p>
            <button type="button" disabled={busy} onClick={() => void resetCompletedRun()}>
              Begin new run
            </button>
          </details>
          {error && (
            <p className="campaign-card__error" role="alert">
              {error}
            </p>
          )}
        </section>
      ) : (
        <section className="campaign-card" aria-labelledby="current-chapter-title">
          <span className="campaign-hub__eyebrow">
            {save ? `Chapter ${save.results.length + 1} of 2` : 'New campaign'}
          </span>
          <h2 id="current-chapter-title">{chapter?.title}</h2>
          <p>{chapter?.brief}</p>
          {restarting && (
            <p className="campaign-card__notice" role="status">
              This attempt is already active. Restarting creates fresh battle tokens.
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => void launchChapter()}>
            {busy
              ? 'Preparing chapter…'
              : restarting
                ? 'Restart chapter'
                : save?.attempt?.status === 'ready'
                  ? 'Continue chapter'
                  : save
                    ? 'Start chapter'
                    : 'Start Reed March'}
          </button>
          {error && <p className="campaign-card__error">{error}</p>}
        </section>
      )}

      <section className="campaign-journal" aria-labelledby="campaign-journal-title">
        <div>
          <span className="campaign-hub__eyebrow">Campaign record</span>
          <h2 id="campaign-journal-title">Journal</h2>
        </div>
        {save?.results.length ? (
          <ol>
            {save.results.map((result, index) => {
              const entry = campaignChapter(result.chapterId);
              return (
                <li key={result.battleId}>
                  <div>
                    <strong>{entry.title}</strong>
                    <span>{resultLabel(save, index)}</span>
                  </div>
                  <small>
                    Resolved at tick {result.outcome.resolvedTick} · {result.outcome.reason}
                  </small>
                </li>
              );
            })}
          </ol>
        ) : (
          <p>No battles recorded yet.</p>
        )}
      </section>
    </main>
  );
}
