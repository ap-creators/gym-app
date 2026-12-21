# Linting (ESLint)

Issue #215. ESLint reads the app code and stops a deploy on mistakes that a
person would only meet on the phone: a hook called conditionally, a stale
value in an effect, a variable that is never defined.

## What is checked

`eslint.config.js`, run by `pnpm lint` (without pnpm:
`node node_modules/eslint/bin/eslint.js src public/sw.js vite.config.js eslint.config.js`).

| Files | Rules |
| --- | --- |
| `src/**/*.{js,jsx}` | `@eslint/js` recommended; the rules of hooks and the React Compiler checks of `eslint-plugin-react-hooks` (`recommended-latest`), with `exhaustive-deps` raised to an error; `eslint-plugin-react-refresh` for `.jsx` |
| `public/sw.js` | `@eslint/js` recommended, service worker globals |
| `vite.config.js`, `eslint.config.js` | `@eslint/js` recommended, Node globals |

Two deliberate options: an empty `catch {}` is allowed (the app ignores a full
or blocked localStorage that way), and `const { id: _old, ...rest } = row`
does not count as an unused variable.

Not linted for now: `tests/`, `scripts/` (Node scripts, mostly regexes over
the sources: 31 findings, 23 of them `no-regex-spaces` in contract tests) and
`supabase/functions` (Deno, TypeScript).

The step «Lint» in `.github/workflows/pages.yml` runs before the tests: a new
error stops the deploy.

## What was fixed when ESLint came in

- `src/lib/supabaseRoute.js`: the route switch was a local function named
  `use`, which ESLint takes for React's `use` hook (three false «rules of
  hooks» errors). Renamed to `switchTo`; behaviour unchanged.
- Dead code removed: an unused `InfoRow` and `NO_DATA` in the catalog, unused
  imports (`startProgram`, `formatRussianCount`, `programFilterOptions`),
  unused totals in the program detail, the unused `scheduleMode` prop default,
  `focusReps` in the workout screen.
- A redundant first value (`delta = 1`, the service worker's `payload = {}`)
  and a redundant `Boolean()` call.

**After this there are no errors of the rules of hooks** (`react-hooks/rules-of-hooks`).

## What was put off, and how

The findings below were in the code before ESLint came in. Fixing them changes
how screens load and refresh, so each needs its own check on the screens it
touches. They are listed in `eslint-suppressions.json` (ESLint's bulk
suppressions): ESLint does not report them, but **a new one in any file is an
error**.

| Rule | Count | What it means |
| --- | --- | --- |
| `react-hooks/set-state-in-effect` | 42 in 24 files | state set right inside an effect: an extra render, sometimes a flash of the old screen |
| `react-hooks/exhaustive-deps` | 20 in 11 files | an effect or memo that misses a value it reads: it may show stale data |
| `react-refresh/only-export-components` | 5 | a `.jsx` file that also exports helpers: hot reload in `vite dev` loses state (development only) |
| `react-hooks/refs` | 3 | a ref written during render (`PullToRefresh`, `ResultSetV2`) |
| `react-hooks/purity` | 3 | `Date.now()` / `Math.random()` called from render code (`WorkoutSessionScreenV3` clock skew; `StatisticsScreenV3` photo id, inside an event handler) |

When you fix one of them, ESLint fails with «There are suppressions left that
do not occur anymore»: run `pnpm lint --prune-suppressions` and commit the
smaller `eslint-suppressions.json`. Never run `--suppress-all` again to hide a
new error: fix it, or disable that one line with a reason
(`// eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on purpose: …`).

## TypeScript

Assessed, not started. The app is about 18 400 lines of JavaScript in 132
files, and 106 contract tests read the sources by their `.js` / `.jsx` paths,
so renaming files to `.ts` / `.tsx` would rewrite most of the tests in one go.
A gentler path, if wanted, is a separate issue: `// @ts-check` with JSDoc types
in `src/lib` first (sessions, programs, results), checked by `tsc --noEmit`
without renaming files.
