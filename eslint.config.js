// ESLint for the app code (#215). Rules and what was put off: docs/linting.md.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

const app = ['src/**/*.{js,jsx}'];

export default [
  {
    files: [...app, 'public/sw.js', '*.config.js'],
    ...js.configs.recommended,
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      ...js.configs.recommended.rules,
      // `catch {}` is how the app ignores a full or blocked localStorage and other optional steps.
      'no-empty': ['error', { allowEmptyCatch: true }],
      // `const { id: _old, ...rest } = row` drops a key on purpose.
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    files: app,
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    files: ['public/sw.js'],
    languageOptions: { sourceType: 'script', globals: globals.serviceworker },
  },
  {
    files: ['*.config.js'],
    languageOptions: { globals: globals.node },
  },
  // The rules of hooks and the React Compiler checks.
  { files: app, ...reactHooks.configs.flat['recommended-latest'] },
  {
    files: app,
    rules: {
      // A missing dependency shows stale data on screen: new code may not add one.
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  // Hot reload in `vite dev` keeps a component's state only if its file exports components alone.
  { files: ['src/**/*.jsx'], ...reactRefresh.configs.vite },
];
