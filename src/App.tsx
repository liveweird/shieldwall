import { useEffect, useRef, useState } from 'react';
import { createPrototypeScene } from './prototype/graphics';
import type {
  CameraView,
  FrameSample,
  Population,
  PrototypeScene,
  QualityProfile,
  RendererPreference,
} from './prototype/contract';
import {
  acceptBenchmarkSample,
  benchmarkPhases,
  browserEnvironment,
  completedBenchmarkReport,
  nextPhase,
  startBenchmarkRun,
  type BenchmarkRun,
} from './prototype/benchmark';

interface Settings {
  population: Population;
  paused: boolean;
  speed: 1 | 2 | 4;
  view: CameraView;
  quality: QualityProfile;
}

interface ActiveBenchmark {
  run: BenchmarkRun;
  before: Settings;
  timeoutId: number;
}

const populations: Population[] = [24, 80, 200];
const speeds = [1, 2, 4] as const;
const views: { id: CameraView; label: string }[] = [
  { id: 'overview', label: 'Overlook' },
  { id: 'tactical', label: 'Formation' },
  { id: 'close', label: 'Close combat' },
];

function number(value: number | undefined, digits = 0): string {
  return value == null ? '—' : value.toFixed(digits);
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PrototypeScene | null>(null);
  const [renderer, setRenderer] = useState<RendererPreference>(() =>
    new URLSearchParams(location.search).get('renderer') === 'webgl' ? 'webgl' : 'auto',
  );
  const [quality, setQuality] = useState<QualityProfile>(() =>
    new URLSearchParams(location.search).get('quality') === 'procedural'
      ? 'procedural-baseline'
      : 'skinned-lod',
  );
  const [population, setPopulation] = useState<Population>(24);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [view, setView] = useState<CameraView>('overview');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [metrics, setMetrics] = useState<FrameSample | null>(null);
  const [benchmarkProgress, setBenchmarkProgress] = useState<number | null>(null);
  const [benchmarkMessage, setBenchmarkMessage] = useState('');
  const [benchmarkReport, setBenchmarkReport] = useState<ReturnType<
    typeof completedBenchmarkReport
  > | null>(null);
  const activeBenchmark = useRef<ActiveBenchmark | null>(null);
  const settings = useRef<Settings>({ population, paused, speed, view, quality });
  settings.current = { population, paused, speed, view, quality };

  function applySettings(value: Settings) {
    settings.current = value;
    setPopulation(value.population);
    setPaused(value.paused);
    setSpeed(value.speed);
    setView(value.view);
    setMetrics(null);
    const currentScene = scene.current;
    if (!currentScene) return;
    currentScene.setPopulation(value.population);
    currentScene.setPaused(value.paused);
    currentScene.setSpeed(value.speed);
    currentScene.setView(value.view);
  }

  function cancelBenchmark(message: string) {
    const active = activeBenchmark.current;
    if (!active) return;
    activeBenchmark.current = null;
    window.clearTimeout(active.timeoutId);
    setBenchmarkProgress(null);
    setBenchmarkMessage(message);
    applySettings(active.before);
  }

  function armBenchmarkTimeout(active: ActiveBenchmark) {
    window.clearTimeout(active.timeoutId);
    active.timeoutId = window.setTimeout(
      () =>
        cancelBenchmark('Benchmark stopped because a phase did not produce a valid measurement.'),
      60_000,
    );
  }

  function beginBenchmark() {
    if (!scene.current || activeBenchmark.current) return;
    const before = { ...settings.current };
    const run = startBenchmarkRun(before.quality, new Date().toISOString());
    const phase = nextPhase(run);
    if (!phase) return;
    const active: ActiveBenchmark = { run, before, timeoutId: 0 };
    activeBenchmark.current = active;
    armBenchmarkTimeout(active);
    setBenchmarkReport(null);
    setBenchmarkProgress(0);
    setBenchmarkMessage('');
    applySettings({
      ...before,
      population: phase.population,
      view: phase.view,
      paused: false,
      speed: 1,
    });
  }

  function handleBenchmarkSample(sample: FrameSample) {
    const active = activeBenchmark.current;
    if (!active) return;
    let updated: BenchmarkRun;
    try {
      updated = acceptBenchmarkSample(active.run, sample);
    } catch (failure) {
      cancelBenchmark(failure instanceof Error ? failure.message : String(failure));
      return;
    }
    if (updated === active.run) return;
    active.run = updated;
    const phase = nextPhase(updated);
    if (!phase) {
      activeBenchmark.current = null;
      window.clearTimeout(active.timeoutId);
      setBenchmarkReport(completedBenchmarkReport(updated));
      setBenchmarkProgress(null);
      setBenchmarkMessage('Six measurements captured.');
      applySettings(active.before);
      return;
    }
    armBenchmarkTimeout(active);
    setBenchmarkProgress(updated.samples.length);
    applySettings({ ...settings.current, population: phase.population, view: phase.view });
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true;
    let instance: PrototypeScene | undefined;
    setStatus('loading');
    setMetrics(null);
    setError('');

    let previousSize: string | undefined;
    const observer = new ResizeObserver(() => {
      const size = `${element.clientWidth}x${element.clientHeight}`;
      if (previousSize !== undefined && size !== previousSize) {
        cancelBenchmark('Benchmark stopped because the viewport changed.');
      }
      previousSize = size;
      instance?.resize();
    });
    observer.observe(element);

    void createPrototypeScene(element, {
      renderer,
      quality,
      population: settings.current.population,
      onMetrics: (sample) => {
        const current = settings.current;
        if (
          active &&
          sample.quality === current.quality &&
          sample.population === current.population &&
          sample.view === current.view &&
          sample.paused === current.paused &&
          sample.speed === current.speed
        ) {
          setMetrics(sample);
          handleBenchmarkSample(sample);
        }
      },
    })
      .then((created) => {
        if (!active) {
          created.dispose();
          return;
        }
        instance = created;
        scene.current = created;
        const current = settings.current;
        created.setPopulation(current.population);
        created.setPaused(current.paused);
        created.setSpeed(current.speed);
        created.setView(current.view);
        created.resize();
        setStatus('ready');
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setError(failure instanceof Error ? failure.message : String(failure));
        setStatus('error');
      });

    return () => {
      active = false;
      if (activeBenchmark.current) window.clearTimeout(activeBenchmark.current.timeoutId);
      activeBenchmark.current = null;
      observer.disconnect();
      if (scene.current === instance) scene.current = null;
      instance?.dispose();
    };
  }, [renderer, quality, attempt]);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || status !== 'ready' || activeBenchmark.current)
        return;
      if (
        event.target instanceof HTMLElement &&
        ['BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'A'].includes(event.target.tagName)
      )
        return;
      event.preventDefault();
      setPaused((previous) => !previous);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [status]);

  useEffect(() => {
    const visibilityChanged = () => {
      if (document.hidden) cancelBenchmark('Benchmark stopped because the tab was hidden.');
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => document.removeEventListener('visibilitychange', visibilityChanged);
  }, []);

  useEffect(() => {
    setMetrics(null);
    scene.current?.setPaused(paused);
  }, [paused]);

  function changePopulation(value: Population) {
    setPopulation(value);
    setMetrics(null);
    scene.current?.setPopulation(value);
  }

  function changeView(value: CameraView) {
    setView(value);
    setMetrics(null);
    scene.current?.setView(value);
  }

  function changeSpeed(value: 1 | 2 | 4) {
    setSpeed(value);
    setMetrics(null);
    setPaused(false);
    scene.current?.setSpeed(value);
  }

  function reset() {
    scene.current?.reset();
    setView('overview');
    setMetrics(null);
  }

  function downloadJson(record: unknown, filename: string) {
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveMetrics() {
    if (!metrics) return;
    downloadJson(
      {
        fixture: 'ford-rendering-spike',
        capturedAt: new Date().toISOString(),
        ...browserEnvironment(),
        ...metrics,
      },
      `shieldwall-${metrics.quality}-${metrics.population}-${metrics.view}-metrics.json`,
    );
  }

  const benchmarking = benchmarkProgress !== null;

  const ready = status === 'ready';

  return (
    <main className="game-shell">
      <header className="masthead">
        <div className="identity">
          <span className="brand-mark" aria-hidden="true">
            <i />
          </span>
          <div>
            <h1>Shieldwall</h1>
            <span className="subtitle">
              Battlefield prototype ·{' '}
              <a className="prototype-link" href="/?mode=command">
                Command engine
              </a>
              {' · '}
              <a className="prototype-link" href="/?mode=command&arena=skirmish&spectate=1">
                CPU vs CPU
              </a>
            </span>
          </div>
        </div>
        <div className="map-title">
          <span>Skirmish ground</span>
          <strong>Ford of the Reed</strong>
        </div>
        <div className="status">
          <span className={`status-dot ${paused || !ready ? 'muted' : ''}`} />
          <span>
            {status === 'loading'
              ? 'Loading'
              : status === 'error'
                ? 'Unavailable'
                : paused
                  ? 'Paused'
                  : 'Running'}
          </span>
        </div>
        <label className="renderer-select">
          <span className="sr-only">Renderer</span>
          <select
            value={renderer}
            disabled={status === 'loading' || benchmarking}
            onChange={(event) => setRenderer(event.target.value as RendererPreference)}
          >
            <option value="auto">Auto renderer</option>
            <option value="webgl">WebGL 2</option>
          </select>
        </label>
        <label className="renderer-select">
          <span className="sr-only">Character model</span>
          <select
            value={quality}
            disabled={status === 'loading' || benchmarking}
            onChange={(event) => setQuality(event.target.value as QualityProfile)}
          >
            <option value="procedural-baseline">Procedural</option>
            <option value="skinned-lod">Rigged GLB</option>
          </select>
        </label>
      </header>

      <section className="battlefield" aria-label="Interactive 3D battlefield">
        <canvas
          key={`${renderer}-${quality}-${attempt}`}
          className={benchmarking ? 'benchmarking' : undefined}
          ref={canvas}
          aria-label="Three-dimensional skirmish rendering demonstration"
          tabIndex={0}
        />

        <div className="battle-overlay">
          <div className="force-banner allied">
            <span className="faction-mark" aria-hidden="true" />
            <div>
              <small>Reed warband</small>
              <strong>{population / 2}</strong>
            </div>
          </div>
          <div className="force-banner opposing">
            <span className="faction-mark" aria-hidden="true" />
            <div>
              <small>Hill warband</small>
              <strong>{population / 2}</strong>
            </div>
          </div>
        </div>

        <aside className="performance" aria-label="Rendering performance">
          <div className="performance-title">
            <span>Frame performance</span>
            <span className="backend">{metrics?.backend ?? '—'}</span>
          </div>
          <div className="primary-metric">
            <strong>{number(metrics?.fps)}</strong>
            <span>fps</span>
            <div>
              <b>{number(metrics?.frameTimeMs, 1)} ms</b>
              <small>Frame interval</small>
            </div>
          </div>
          <dl>
            <div>
              <dt>CPU submit/update</dt>
              <dd>{number(metrics?.cpuFrameTimeMs, 1)} ms</dd>
            </div>
            <div>
              <dt>GPU span (latest)</dt>
              <dd>
                {metrics?.gpuFrameTimeMs == null ? '—' : `${number(metrics.gpuFrameTimeMs, 1)} ms`}
              </dd>
            </div>
            <div>
              <dt>95th percentile</dt>
              <dd>{number(metrics?.p95FrameTimeMs, 1)} ms</dd>
            </div>
            <div>
              <dt>99th percentile</dt>
              <dd>{number(metrics?.p99FrameTimeMs, 1)} ms</dd>
            </div>
            <div>
              <dt>Resolution</dt>
              <dd>{metrics ? `${metrics.width} × ${metrics.height}` : '—'}</dd>
            </div>
            <div>
              <dt>Camera distance</dt>
              <dd>{number(metrics?.cameraDistance, 1)} m</dd>
            </div>
            {metrics?.quality === 'skinned-lod' && (
              <div>
                <dt>High / low detail</dt>
                <dd>
                  {metrics.highDetailFigures} / {metrics.lowDetailFigures}
                </dd>
              </div>
            )}
          </dl>
          <button
            type="button"
            className="capture"
            onClick={saveMetrics}
            disabled={!metrics || benchmarking}
          >
            Save measurement
          </button>
          <div className="benchmark-controls">
            {benchmarking ? (
              <button
                type="button"
                className="capture"
                onClick={() => cancelBenchmark('Benchmark cancelled.')}
              >
                Cancel benchmark
              </button>
            ) : (
              <button
                type="button"
                className="capture"
                onClick={beginBenchmark}
                disabled={!ready || benchmarking}
              >
                Run benchmark
              </button>
            )}
            <div className="benchmark-status" aria-live="polite">
              {benchmarking
                ? `Phase ${benchmarkProgress + 1} of ${benchmarkPhases.length}: ${population} figures · ${view}`
                : benchmarkMessage}
            </div>
            {benchmarkReport && (
              <>
                <table className="benchmark-table" aria-label="Benchmark results">
                  <thead>
                    <tr>
                      <th>Figures</th>
                      <th>View</th>
                      <th>FPS</th>
                      <th>CPU ms</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarkReport.samples.map((sample) => (
                      <tr key={`${sample.population}-${sample.view}`}>
                        <td>{sample.population}</td>
                        <td>{sample.view}</td>
                        <td>{number(sample.fps, 1)}</td>
                        <td>{number(sample.cpuFrameTimeMs, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  type="button"
                  className="capture"
                  onClick={() =>
                    downloadJson(
                      benchmarkReport,
                      `shieldwall-${benchmarkReport.quality}-benchmark.json`,
                    )
                  }
                >
                  Save benchmark report
                </button>
              </>
            )}
          </div>
        </aside>

        {status !== 'ready' && (
          <div className="loading-shade">
            {status === 'loading' ? (
              <div role="status">
                <span className="spinner" />
                <h2>Preparing the battlefield</h2>
              </div>
            ) : (
              <div role="alert">
                <h2>Renderer unavailable</h2>
                <p>{error}</p>
                <button onClick={() => setAttempt((value) => value + 1)}>Retry</button>
                {renderer !== 'webgl' && (
                  <button onClick={() => setRenderer('webgl')}>Try WebGL 2</button>
                )}
                {quality !== 'procedural-baseline' && (
                  <button onClick={() => setQuality('procedural-baseline')}>
                    Try procedural models
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div className="camera-hints">
          Drag to orbit <span>·</span> Right drag to pan <span>·</span> Scroll to zoom
        </div>
      </section>

      <footer className="command-bar">
        <fieldset disabled={!ready || benchmarking}>
          <legend>Camera</legend>
          <div className="button-group">
            {views.map((item) => (
              <button
                key={item.id}
                aria-pressed={view === item.id}
                onClick={() => changeView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={!ready || benchmarking}>
          <legend>Combatants</legend>
          <div className="button-group numbers">
            {populations.map((value) => (
              <button
                key={value}
                aria-pressed={population === value}
                onClick={() => changePopulation(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={!ready || benchmarking}>
          <legend>Animation speed</legend>
          <div className="button-group speed-group">
            <button
              type="button"
              aria-label={paused ? 'Resume' : 'Pause'}
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
            </button>
            {speeds.map((value) => (
              <button
                key={value}
                aria-pressed={!paused && speed === value}
                onClick={() => changeSpeed(value)}
              >
                {value}×
              </button>
            ))}
          </div>
        </fieldset>
        <button className="reset" type="button" disabled={!ready || benchmarking} onClick={reset}>
          Reset demonstration
        </button>
      </footer>
    </main>
  );
}
