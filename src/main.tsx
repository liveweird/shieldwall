import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

const commandMode = new URLSearchParams(location.search).get('mode') === 'command';
const Preview = commandMode
  ? lazy(() =>
      import('./command/CommandPreview').then(({ CommandPreview }) => ({
        default: CommandPreview,
      })),
    )
  : lazy(() => import('./App').then(({ App }) => ({ default: App })));

createRoot(root).render(
  <Suspense fallback={<p role="status">Preparing Shieldwall…</p>}>
    <Preview />
  </Suspense>,
);
