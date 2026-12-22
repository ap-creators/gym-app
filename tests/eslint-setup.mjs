// Issue #215: ESLint checks the app code with the rules of hooks, locally and in CI.
// Issue #296: the findings put off when it came in are fixed, and nothing is put off again.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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

// Issue #296: nothing is put off. The 73 findings that predated the linter are fixed, their list
// (eslint-suppressions.json) is gone and does not come back, and `pnpm lint` passes without it.
assert(!existsSync(new URL('eslint-suppressions.json', root)), 'eslint-suppressions.json is gone: a new finding is fixed, not put off');
assert.doesNotMatch(pkg.scripts.lint, /suppress/, '`pnpm lint` puts nothing off');
assert.doesNotMatch(workflow, /--suppress|--prune-suppressions/, 'nor does the deploy');

// A rule is switched off for one line and with its reason, never for a file or without a word.
const linted = [...readdirSync(new URL('src/', root), { recursive: true }).map((file) => `src/${file.replaceAll('\\', '/')}`).filter((file) => /\.jsx?$/.test(file)), 'public/sw.js'];
assert.ok(linted.length > 100, 'the app code is found');
for (const file of linted) {
  for (const [index, line] of read(file).split('\n').entries()) {
    if (!line.includes('eslint-disable')) continue;
    assert.match(line, /eslint-disable(?:-next)?-line [\w@/-]+(?:, ?[\w@/-]+)* -- \S/, `${file}:${index + 1}: a rule is switched off for one line, by name and with «-- reason»`);
  }
}

// What replaced the put-off code is in place and written down: state that follows a prop or a
// request is reset while rendering, and a .jsx file exports components only.
const changed = read('src/lib/useChanged.js');
assert.match(changed, /export function useChanged\(\.\.\.values\)/);
assert.match(changed, /Object\.is\(value, values\[index\]\)\)\) return false;\n\s*setSeen\(values\);\n\s*return true;/, 'true on the render where a value changed, and only on it');
assert.match(read('src/lib/useWorkoutOrder.js'), /export function useWorkoutOrder\(/);
assert.doesNotMatch(read('src/components/WorkoutOrder.jsx'), /export function use[A-Z]/, 'a hook is not exported next to components');
assert.match(read('src/lib/useAppTheme.js'), /useSyncExternalStore\(watchTheme, currentTheme/);

const docs = read('docs/linting.md');
assert.match(docs, /## Nothing is put off \(#296\)/);
assert.match(docs, /useChanged/);
assert.match(docs, /useEffectEvent/);
const agents = read('AGENTS.md');
assert.match(agents, /## Linting \(ESLint\)/);
assert.match(agents, /nothing is put off/);

console.log('ESLint setup: rules of hooks, CI step, and nothing put off.');
