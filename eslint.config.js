import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'coverage/**',
      'dist/**',
      'node_modules/**',
      'packages/contracts/src/generated.ts',
      'playwright-report/**',
      'public/assets/**',
      'test-results/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // The disposable M0 benchmark synchronizes scene state through refs and effects.
    // Keep the stronger defaults for production code without changing prototype behavior here.
    files: ['src/App.tsx'],
    rules: {
      'react-hooks/exhaustive-deps': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    files: [
      'packages/contracts/src/**/*.ts',
      'packages/simulation/src/clock.ts',
      'packages/simulation/src/demoScenario.ts',
      'packages/simulation/src/session.ts',
      'packages/simulation/src/workerSession.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*'],
              message: 'Browser-neutral domain modules must not import Node.js built-ins.',
            },
            {
              group: [
                '@babylonjs/*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                '../../../src',
                '../../../src/**',
                '**/renderer/**',
              ],
              message:
                'Browser-neutral domain modules must not depend on React, rendering, or app-layer code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
