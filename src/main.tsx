import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

const mode = new URLSearchParams(location.search).get('mode');
const Preview =
  mode === 'campaign'
    ? lazy(() =>
        import('./campaign/CampaignHub').then(({ CampaignHub }) => ({ default: CampaignHub })),
      )
    : mode === 'command'
      ? lazy(() =>
          import('./command/CommandPreview').then(({ CommandPreview }) => ({
            default: CommandPreview,
          })),
        )
      : mode === 'setup'
        ? lazy(() =>
            import('./sandbox/SandboxBuilder').then(({ SandboxBuilder }) => ({
              default: SandboxBuilder,
            })),
          )
        : lazy(() => import('./App').then(({ App }) => ({ default: App })));

createRoot(root).render(
  <Suspense fallback={<p role="status">Preparing Shieldwall…</p>}>
    <Preview />
  </Suspense>,
);
