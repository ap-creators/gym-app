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

## Nothing is put off (#296)

When ESLint came in, 73 findings that predated it were listed in
`eslint-suppressions.json` and left for later. Issue #296 fixed them all and
removed the file. **It does not come back**: a new error is fixed, or that one
line is switched off with its reason
(`// eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on purpose: …`).
Never run `--suppress-all`; `tests/eslint-setup.mjs` fails on the file and on
a switch-off without a reason.

How those findings were fixed, and how new code avoids them:

| Rule | Was | How it is written now |
| --- | --- | --- |
| `react-hooks/set-state-in-effect` | 42 | State that follows a prop or a request is reset **while rendering**, on the render where the value changes: `const changed = useChanged(programId, reloadKey); if (changed) { setLoading(true); setError(''); }` (`src/lib/useChanged.js`). The effect only starts the request. The screen no longer shows the old state for one frame. The first render answers `false`, so the initial state must already be the reset one. |
| `react-hooks/exhaustive-deps` | 20 | An effect that must not start over when a value changes reads that value through `useEffectEvent` (the autoplay of the banner and of the workout card, the row of a set, the sync of a running workout). A function a memo needs is a `useCallback`, and its name is in the list. |
| `react-refresh/only-export-components` | 5 | A `.jsx` file exports components only. The hook `useWorkoutOrder` moved to `src/lib/useWorkoutOrder.js`; helpers used in one file lost their `export`; two that nobody called were removed. |
| `react-hooks/refs` | 3 | A ref is written in a layout effect, not while rendering (`PullToRefresh`, `ResultSetV2`). |
| `react-hooks/purity` | 3 | `Date.now()` is read once in a `useState` initializer (the clock skew of a workout; a moved start mounts the timer anew by its `key`); the id of a progress photo is made outside the component. |

Two places changed more than their lines:

- **The home screen** keeps the workouts of the days already read in state
  (`workoutCache`, a new `Map` on every change) instead of a ref, so the day in
  view is shown from it while rendering.
- **The theme** is read with `useSyncExternalStore` (`src/lib/useAppTheme.js`).

## TypeScript

Assessed, not started. The app is about 18 400 lines of JavaScript in 132
files, and 106 contract tests read the sources by their `.js` / `.jsx` paths,
so renaming files to `.ts` / `.tsx` would rewrite most of the tests in one go.
A gentler path, if wanted, is a separate issue: `// @ts-check` with JSDoc types
in `src/lib` first (sessions, programs, results), checked by `tsc --noEmit`
without renaming files.
