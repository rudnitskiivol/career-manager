import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const coreIsolation = {
  patterns: [
    {
      group: [
        '@ui',
        '@ui/*',
        '@platform',
        '@platform/*',
        'electron',
        'node:*',
        'fs',
        'path',
        'react',
        'react-dom',
        'react-dom/*',
      ],
      message:
        'Ядро (src/core) должно оставаться чистым TypeScript: ни UI, ни платформы, ни Node API. См. docs/plan.md, раздел 4.',
    },
  ],
};

const coreDeterminism = [
  {
    object: 'Math',
    property: 'random',
    message: 'В ядре запрещён Math.random(): используйте инжектируемый PRNG от seed.',
  },
  {
    object: 'Date',
    property: 'now',
    message: 'В ядре запрещён Date.now(): игровое время передаётся в состоянии.',
  },
];

export default tseslint.config(
  // .claude/worktrees — копии веток со своими tsconfig: у каждой свой lint.
  { ignores: ['dist/**', 'release/**', 'node_modules/**', 'artifacts/**', 'reference-local/**', '.claude/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    files: ['electron/**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.commonjs },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['src/core/**/*.ts'],
    ignores: ['src/core/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', coreIsolation],
      'no-restricted-properties': ['error', ...coreDeterminism],
    },
  },
);
