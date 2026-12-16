import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintReact from '@eslint-react/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

// @eslint-react's TypeScript preset, less the rules eslint-plugin-react-hooks already reports.
const reactPlugins = eslintReact.configs['recommended-typescript'].plugins;
const reactRules = {
  ...eslintReact.configs['recommended-typescript'].rules,
  ...eslintReact.configs['disable-conflict-eslint-plugin-react-hooks'].rules,
  // react-hooks owns these two: two plugins on one rule report twice.
  '@eslint-react/exhaustive-deps': 'off',
  '@eslint-react/set-state-in-effect': 'off',
  // Style rules are off: Prettier and review own style.
  '@eslint-react/jsx-no-children-prop': 'off',
  '@eslint-react/no-use-context': 'off',
  '@eslint-react/no-context-provider': 'off',
  '@eslint-react/no-unnecessary-use-prefix': 'off',
  '@eslint-react/use-state': 'off',
  '@eslint-react/naming-convention-ref-name': 'off',
  '@eslint-react/naming-convention-id-name': 'off',
};

// Every React surface: the component library, the client runtime, the lab and each SPA (.ts too).
const REACT_FILES = [
  'packages/react-ui/**/*.{ts,tsx}',
  'packages/client-runtime/**/*.{ts,tsx}',
  'lab/ui/**/*.{ts,tsx}',
  'workers/notes-app-worker/**/*.{ts,tsx}',
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.wrangler/**',
      // pnpm's store sits in the checkout so it hardlinks rather than copies.
      '**/.pnpm-store/**',
      '**/coverage/**',
      '**/coverage-react/**',
      '**/*.d.ts',
      // By extension: a `**/scripts/**` ignore cannot be undone for the .mjs tooling it lints.
      '**/scripts/**/*.{js,cjs,jsx,ts,tsx}',
      '**/playwright-report/**',
      '**/test-results/**',
      // The specs bddgen writes from each suite's .feature files.
      '**/e2e/.features-gen*/**',
      // A worktree a harness creates inside the tree belongs to another branch.
      '**/.claude/**',
    ],
  },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  // One project service for every workspace glob. It throws on a file no tsconfig claims, so this
  // scope stays within check-tsconfig-claims.mjs's scopes.
  {
    files: [
      'packages/*/**/*.ts',
      'packages/*/**/*.tsx',
      'workers/*/**/*.ts',
      'workers/*/**/*.tsx',
      'lab/*/**/*.ts',
      'lab/*/**/*.tsx',
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Promise discipline everywhere type information exists. A worker listed here by its literal
  // `workers/<dir>/**/*.ts` glob is what check-product-wiring's C12 looks for.
  {
    files: [
      'packages/shared/**/*.ts',
      'packages/product-manifest/**/*.ts',
      'packages/spa-host/**/*.ts',
      'packages/ui-inspector/**/*.ts',
      'packages/react-ui/**/*.ts',
      'packages/client-runtime/**/*.ts',
      'workers/api-gateway-worker/**/*.ts',
      'workers/notes-worker/**/*.ts',
      'workers/notes-app-worker/**/*.ts',
    ],
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/require-await': 'error',
      // Explicit assertions like `response.json() as Type` stay.
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    },
  },

  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',

      complexity: ['warn', { max: 20 }],
      'max-depth': ['warn', { max: 4 }],

      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      'prefer-const': 'error',
      'no-var': 'error',
      eqeqeq: ['error', 'always'],
    },
  },

  {
    files: REACT_FILES,
    plugins: {
      ...reactPlugins,
      'react-hooks': reactHooks,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      ...reactRules,
      ...reactHooks.configs.recommended.rules,
      '@eslint-react/no-unstable-context-value': 'warn',
      '@eslint-react/no-array-index-key': 'warn',
      '@eslint-react/no-nested-component-definitions': 'error',

      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // setState in an effect is legitimate for form resets and syncing external state.
      'react-hooks/set-state-in-effect': 'off',

      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      // Async event handlers in JSX are allowed.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },

  // MarkdownView renders model output as React children, never HTML. Math.tsx alone is exempt, for
  // KaTeX's `trust: false` HTML string; a glob would admit a second HTML-producing file.
  {
    files: ['packages/react-ui/src/markdown/**/*.{ts,tsx}'],
    ignores: ['packages/react-ui/src/markdown/Math.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            'MarkdownView renders React children only — never HTML strings. See packages/react-ui/README.md.',
        },
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: 'MarkdownView must not build DOM from strings.',
        },
      ],
    },
  },

  // `@workers/shared` is types-only in the lab's `screens/` and `fixtures/`: a value import would
  // pull hono and better-auth into the browser dev bundle.
  {
    files: ['lab/ui/screens/**/*.{ts,tsx}', 'lab/ui/fixtures/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@workers/shared',
              allowTypeImports: true,
              message:
                'Type-only here. @workers/shared is Workers-side (hono, better-auth); a value ' +
                'import drags that tree into the lab dev bundle. Use `import type`, and put any ' +
                'runtime helper you need in lab/ui/fixtures/ instead.',
            },
          ],
          patterns: [
            {
              group: ['@workers/shared/*'],
              allowTypeImports: true,
              message: 'Type-only here — see the @workers/shared note above.',
            },
          ],
        },
      ],
    },
  },

  // Shipped code never imports the tooling workspace by a relative hop: a Worker would bundle
  // scripts/ with no declared edge. `scripts/lib/__tests__/eslint-boundaries.test.mjs` proves it.
  {
    files: ['workers/*/src/**/*.{ts,tsx,js,mjs}', 'packages/*/src/**/*.{ts,tsx,js,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(\\.\\./)+scripts/',
              message:
                'Shipped code does not import scripts/. Move what you need into a packages/ ' +
                'workspace, declare it in this package.json and import it by name.',
            },
          ],
        },
      ],
    },
  },

  // Plain browser scripts copied verbatim into dist and loaded by <script src>.
  {
    files: ['workers/*/public/**/*.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },

  // Node scripts whose callbacks are serialised into the browser need both global sets.
  {
    files: ['packages/spa-e2e/**/*.mjs', 'workers/*/e2e/**/*.mjs', 'lab/ui/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },

  {
    files: ['workers/*/src/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.worker,
      },
    },
  },

  {
    files: [
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/test/**/*.ts',
      '**/__tests__/**/*.ts',
      '**/e2e/**/*.ts',
      '**/e2e/**/*.tsx',
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      // Test callbacks are often async without an await.
      '@typescript-eslint/require-await': 'off',
      'no-console': 'off',
    },
  },

  // Node-run tooling: scripts/ and the build-time config package. No tsconfig project, so only the
  // syntactic rules apply, `no-undef` above all.
  {
    files: ['packages/client-config/**/*.js', '.opencode/plugins/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },

  prettier
);
