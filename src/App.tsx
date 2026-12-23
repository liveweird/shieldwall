import { useEffect, useRef, useState } from 'react';
import { createPrototypeScene } from './prototype/graphics';
import type {
  CameraView, FrameSample, Population, PrototypeScene, RendererPreference,
} from './prototype/contract';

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
  const [renderer, setRenderer] = useState<RendererPreference>(() => new URLSearchParams(location.search).get('renderer') === 'webgl' ? 'webgl' : 'auto');
  const [population, setPopulation] = useState<Population>(24);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [view, setView] = useState<CameraView>('overview');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [metrics, setMetrics] = useState<FrameSample | null>(null);
  const settings = useRef({ population, paused, speed, view });
  settings.current = { population, paused, speed, view };

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let active = true;
    let instance: PrototypeScene | undefined;
    setStatus('loading');
    setMetrics(null);
    setError('');

    const observer = new ResizeObserver(() => instance?.resize());
    observer.observe(element);

    void createPrototypeScene(element, {
      renderer,
      population: settings.current.population,
      onMetrics: (sample) => {
        const current = settings.current;
        if (active && sample.population === current.population && sample.view === current.view &&
          sample.paused === current.paused && sample.speed === current.speed) setMetrics(sample);
      },
    }).then((created) => {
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
    }).catch((failure: unknown) => {
      if (!active) return;
      setError(failure instanceof Error ? failure.message : String(failure));
      setStatus('error');
    });

    return () => {
      active = false;
      observer.disconnect();
      if (scene.current === instance) scene.current = null;
      instance?.dispose();
    };
  }, [renderer, attempt]);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || status !== 'ready') return;
      if (event.target instanceof HTMLElement &&
        ['BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'A'].includes(event.target.tagName)) return;
      event.preventDefault();
      setPaused(previous => !previous);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [status]);

  useEffect(() => { setMetrics(null); scene.current?.setPaused(paused); }, [paused]);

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

  function saveMetrics() {
    if (!metrics) return;
    const record = {
      fixture: 'ford-rendering-spike',
      capturedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      logicalProcessors: navigator.hardwareConcurrency,
      devicePixelRatio: window.devicePixelRatio,
      ...metrics,
    };
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shieldwall-${population}-${view}-metrics.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const ready = status === 'ready';

  return (
    <main className="game-shell">
      <header className="masthead">
        <div className="identity">
          <span className="brand-mark" aria-hidden="true"><i /></span>
          <div>
            <h1>Shieldwall</h1>
            <span className="subtitle">Battlefield prototype</span>
          </div>
        </div>
        <div className="map-title">
          <span>Skirmish ground</span>
          <strong>Ford of the Reed</strong>
        </div>
        <div className="status">
          <span className={`status-dot ${paused || !ready ? 'muted' : ''}`} />
          <span>{status === 'loading' ? 'Loading' : status === 'error' ? 'Unavailable' : paused ? 'Paused' : 'Running'}</span>
        </div>
        <label className="renderer-select">
          <span className="sr-only">Renderer</span>
          <select value={renderer} disabled={status === 'loading'} onChange={event => setRenderer(event.target.value as RendererPreference)}>
            <option value="auto">Auto renderer</option>
            <option value="webgl">WebGL 2</option>
          </select>
        </label>
      </header>

      <section className="battlefield" aria-label="Interactive 3D battlefield">
        <canvas key={`${renderer}-${attempt}`} ref={canvas} aria-label="Three-dimensional skirmish rendering demonstration" tabIndex={0} />

        <div className="battle-overlay">
          <div className="force-banner allied">
            <span className="faction-mark" aria-hidden="true" />
            <div><small>Reed warband</small><strong>{population / 2}</strong></div>
          </div>
          <div className="force-banner opposing">
            <span className="faction-mark" aria-hidden="true" />
            <div><small>Hill warband</small><strong>{population / 2}</strong></div>
          </div>
        </div>

        <aside className="performance" aria-label="Rendering performance">
          <div className="performance-title">
            <span>Frame performance</span>
            <span className="backend">{metrics?.backend ?? '—'}</span>
          </div>
          <div className="primary-metric">
            <strong>{number(metrics?.fps)}</strong><span>fps</span>
            <div><b>{number(metrics?.frameTimeMs, 1)} ms</b><small>Frame interval</small></div>
          </div>
          <dl>
            <div><dt>CPU submit/update</dt><dd>{number(metrics?.cpuFrameTimeMs, 1)} ms</dd></div>
            <div><dt>GPU span (latest)</dt><dd>{metrics?.gpuFrameTimeMs == null ? '—' : `${number(metrics.gpuFrameTimeMs, 1)} ms`}</dd></div>
            <div><dt>95th percentile</dt><dd>{number(metrics?.p95FrameTimeMs, 1)} ms</dd></div>
            <div><dt>99th percentile</dt><dd>{number(metrics?.p99FrameTimeMs, 1)} ms</dd></div>
            <div><dt>Resolution</dt><dd>{metrics ? `${metrics.width} × ${metrics.height}` : '—'}</dd></div>
            <div><dt>Camera distance</dt><dd>{number(metrics?.cameraDistance, 1)} m</dd></div>
          </dl>
          <button type="button" className="capture" onClick={saveMetrics} disabled={!metrics}>Save measurement</button>
        </aside>

        {status !== 'ready' && (
          <div className="loading-shade">
            {status === 'loading' ? (
              <div role="status"><span className="spinner" /><h2>Preparing the battlefield</h2></div>
            ) : (
              <div role="alert">
                <h2>Renderer unavailable</h2>
                <p>{error}</p>
                <button onClick={() => setAttempt(value => value + 1)}>Retry</button>
                {renderer !== 'webgl' && <button onClick={() => setRenderer('webgl')}>Try WebGL 2</button>}
              </div>
            )}
          </div>
        )}
        <div className="camera-hints">Drag to orbit <span>·</span> Right drag to pan <span>·</span> Scroll to zoom</div>
      </section>

      <footer className="command-bar">
        <fieldset disabled={!ready}>
          <legend>Camera</legend>
          <div className="button-group">
            {views.map(item => (
              <button key={item.id} aria-pressed={view === item.id} onClick={() => changeView(item.id)}>{item.label}</button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={!ready}>
          <legend>Combatants</legend>
          <div className="button-group numbers">
            {populations.map(value => (
              <button key={value} aria-pressed={population === value} onClick={() => changePopulation(value)}>{value}</button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={!ready}>
          <legend>Animation speed</legend>
          <div className="button-group speed-group">
            <button type="button" aria-label={paused ? 'Resume' : 'Pause'} aria-pressed={paused} onClick={() => setPaused(value => !value)}>
              <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
            </button>
            {speeds.map(value => (
              <button key={value} aria-pressed={!paused && speed === value} onClick={() => changeSpeed(value)}>{value}×</button>
            ))}
          </div>
        </fieldset>
        <button className="reset" type="button" disabled={!ready} onClick={reset}>Reset demonstration</button>
      </footer>
    </main>
  );
}
