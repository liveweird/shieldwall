import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import repositoryConfig from '../../playwright.config.js';

export default defineConfig({
  ...repositoryConfig,
  testDir: fileURLToPath(new URL('../../tests/browser', import.meta.url)),
  outputDir: '/tmp/shieldwall-archive-playwright',
  use: {
    ...repositoryConfig.use,
    baseURL: 'http://127.0.0.1:4173',
  },
  webServer: {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    command: 'pnpm exec vite preview --host 0.0.0.0 --port 4173 --strictPort',
    port: 4173,
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
