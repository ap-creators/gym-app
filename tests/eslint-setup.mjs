// Issue #215: ESLint checks the app code with the rules of hooks, locally and in CI, and the
// findings put off when it came in stay a closed list (eslint-suppressions.json).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const root = new URL('..', import.meta.url);
const pkg = JSON.parse(read('package.json'));

// Locally: one command, over the app code.
assert.match(pkg.scripts.lint ?? '', /^eslint src public\/sw\.js /, '`pnpm lint` runs ESLint over src and the service worker');
for (const name of ['eslint', '@eslint/js', 'eslint-plugin-react-hooks', 'eslint-plugin-react-refresh', 'globals']) {
  assert.match(pkg.devDependencies[name] ?? '', /^\d+\.\d+\.\d+$/, `${name} is a pinned dev dependency`);
}
assert(read('pnpm-lock.yaml').includes("eslint-plugin-react-hooks:\n        specifier: 7.1.1"), 'the lockfile has the linter (CI installs with --frozen-lockfile)');

// In CI: before the tests and the build, so an error stops the deploy.
const workflow = read('.github/workflows/pages.yml');
const lintStep = workflow.indexOf('- name: Lint\n        run: pnpm run lint');
assert(lintStep > 0, 'the deploy workflow has a Lint step');
assert(lintStep > workflow.indexOf('pnpm install --frozen-lockfile'), 'it runs after the install');
assert(lintStep < workflow.indexOf('- name: Build\n'), 'it runs before the build and deploy');

// The rules: hooks, the React Compiler checks and missing dependencies are errors in the app code.
// A folder installed before the linter came in has no ESLint yet: there only the files are checked.
// CI always installs it.
const { ESLint } = await import('eslint').catch((error) => {
  if (process.env.CI) throw error;
  return {};
});
if (ESLint) {
  const eslint = new ESLint({ cwd: fileURLToPath(root) });
  const severity = (rule) => [rule].flat()[0];
  for (const file of ['src/App.jsx', 'src/lib/useAppTheme.js']) {
    const { rules } = await eslint.calculateConfigForFile(file);
    for (const rule of ['react-hooks/rules-of-hooks', 'react-hooks/exhaustive-deps', 'react-hooks/set-state-in-effect', 'react-hooks/refs', 'react-hooks/purity', 'no-undef', 'no-unused-vars']) {
      assert([2, 'error'].includes(severity(rules[rule])), `${rule} is an error in ${file}`);
    }
  }

  // A hook called conditionally is caught.
  const probe = `import { useState } from 'react';\nexport function Probe({ on }) { if (on) { useState(0); } return null; }\n`;
  const [result] = await eslint.lintText(probe, { filePath: 'src/components/Probe.jsx' });
  assert(result.messages.some((message) => message.ruleId === 'react-hooks/rules-of-hooks' && message.severity === 2), 'a conditional hook is an error');
} else {
  console.warn('ESLint is not installed in this folder (pnpm install): its rules were not checked here.');
}
const config = read('eslint.config.js');
assert.match(config, /reactHooks\.configs\.flat\['recommended-latest'\]/, 'the hooks plugin with the React Compiler checks');
assert.match(config, /'react-hooks\/exhaustive-deps': 'error'/, 'a missing dependency is an error');

// The put-off list: no rules of hooks in it, only app code, and nothing new beyond what was there
// when the linter came in (fixing an old finding makes it smaller with --prune-suppressions).
const suppressions = JSON.parse(read('eslint-suppressions.json'));
const ceiling = {
  'react-hooks/set-state-in-effect': 42,
  'react-hooks/exhaustive-deps': 20,
  'react-refresh/only-export-components': 5,
  'react-hooks/refs': 3,
  'react-hooks/purity': 3,
};
const totals = {};
for (const [file, rules] of Object.entries(suppressions)) {
  assert(file.startsWith('src/'), `${file}: only app code has put-off findings`);
  for (const [rule, { count }] of Object.entries(rules)) totals[rule] = (totals[rule] ?? 0) + count;
}
assert(!('react-hooks/rules-of-hooks' in totals), 'no rules-of-hooks error is put off');
for (const [rule, count] of Object.entries(totals)) {
  assert(rule in ceiling, `${rule}: a new kind of finding is fixed, not added to eslint-suppressions.json`);
  assert(count <= ceiling[rule], `${rule}: ${count} put off, more than the ${ceiling[rule]} found when ESLint came in`);
}

// The rules and the put-off findings are written down.
const docs = read('docs/linting.md');
assert.match(docs, /eslint-suppressions\.json/);
assert.match(docs, /--prune-suppressions/);
assert.match(read('AGENTS.md'), /## Linting \(ESLint\)/);

console.log('ESLint setup: rules of hooks, CI step and the put-off list are in place.');
