import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

const query = new URLSearchParams(location.search);
const mode = query.get('mode');
// Old benchmark links passed renderer and quality without an explicit mode.
const legacyPrototype = !mode && (query.has('renderer') || query.has('quality'));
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
        : mode === 'prototype' || legacyPrototype || (mode !== null && mode !== 'home')
          ? lazy(() => import('./App').then(({ App }) => ({ default: App })))
          : lazy(() =>
              import('./landing/LandingMenu').then(({ LandingMenu }) => ({
                default: LandingMenu,
              })),
            );

createRoot(root).render(
  <Suspense fallback={<p role="status">Preparing Shieldwall…</p>}>
    <Preview />
  </Suspense>,
);
