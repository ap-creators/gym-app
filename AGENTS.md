# GYM APP — mandatory implementation standards for AI agents and developers

**Read this file before changing UI.** The source of truth is
[`docs/design-system.md`](docs/design-system.md) and the design tokens in
[`src/styles/design-system.css`](src/styles/design-system.css). The current React/CSS layout
must be inspected as well: older style sheets contain legacy values that are
overridden by later, more specific selectors.

## Typography — APPROVED scale

Inter (`--font-sans`, Arial fallback). The whole app uses **only these four sizes**
(owner's decision, December 2026):

| Size | CSS token | Use |
| --- | --- | --- |
| **20px** | `--text-h1` | the main thing on a screen: workout, recipe or program name, month, big numbers |
| **16px** | `--text-h3` | headings of screens, cards and sheets, exercise names |
| **14px** | `--text-body` | text, fields, main buttons |
| **12px** | `--text-caption` | captions, tags, other buttons |

10px is left only to the five labels of the bottom navigation. The `--gym-type-*`
names are aliases of these tokens. No forced capitals, no justified text, no weight
above 700. `src/styles/type-scale.css`, the last sheet but one.

## Style sheets — one per screen (#210)

- All rules lie in `src/styles/`: `design-system.css` (tokens of both themes), `base.css` (shared), one sheet per screen (`app`, `auth`, `exercises`, `home`, `training`, `program`, `create-program`, `workout`, `statistics`, `nutrition`, `sportpit`, `menu`), then `type-scale.css` and `control-sizes.css`.
- `src/styles/index.js` is the **only** file that imports a sheet, in the order of the cascade. **Never import a `.css` from a component and never add a patch sheet** (`*-fixes`, `*-polish`, `*-dark`, `*-v2`): write the rule into the sheet of its screen, after the rules it changes; a dark rule stands beside the light one.
- Do not add `!important` to win: place the rule later. The number of `!important` may only go down (`tests/style-sheets-layout.mjs`).
- A change that only moves or tidies rules must not change the look: walk the tester with `--styles <folder>` before and after and compare with `node tests/smoke/style-compare.mjs <before> <after>`.

## Controls — two heights

- **38px**, corner 12: every button with a word outside an exercise card, the main ones included.
- **32px**, corner 10: icons, the small buttons of cards and **every field**, in forms and search too.
- A lone 32px icon gets a 44px area for the finger through `::after`.
- A date field is an ordinary 32px field, never wider than what holds it (#292): the rule for every `input[type='date']` is in `src/styles/control-sizes.css`, a new date field needs no styles of its own. Regression test: `tests/date-field-and-date-move.mjs`.
- Tokens `--control-button`, `--control-small`; rules in `src/styles/control-sizes.css`, the last sheet.
- `tests/app-type-and-control-sizes.mjs` checks every stylesheet: do not add a size, change the token.

### Training → Recommendations & Catalog (binding design contract)

- Upper navigation labels (“Рекомендации”, “Каталог”, etc.): **12px**.
- Search text: **14px (S)**; “Создать” and sorting choices: **12px (XS)**.
- Recommendations empty state: “Пока пусто” **16px (M)**;
  explanatory copy **12px (XS)**.
- Catalog program name: **14px (S)**; tags inside program cards
  **12px**, including training place and duration.
- Catalog empty-state explanatory copy: **12px**.
- Filter headings “Место”, “Направление”, “Уровень”:
  **14px (S)**, **normal case** (not uppercase), no decorative letter spacing.
- Filter choices (“Все”, “Силовой”, etc.): **12px (XS)**.
- “Сбросить фильтры”: **12px (XS)**.
- Implementation: the rules under `.exercise-catalog-content` in `src/styles/training.css`.
  Do not undo these rules by writing conflicting declarations elsewhere.

### Training → Exercises (Base / My) — binding design contract

- Exactly **one upper Training tab** named “Упражнения”; **no separate “Мои упражнения” top tab**. Keep the Base/My split *inside* Exercises as a two-way text switcher: **“База” / “Мои упражнения”**.
- Search precedes a **single horizontal row** containing two compact filters (“Группа мышц”, “Оборудование”) and the **same compact “+ Создать” button** used by Training program creation. Both filter **selected values are 12px**; preserve one-row layout down to narrow mobile screens.
- Exercise list rows have **no chevron/arrow**; the **info icon is transparent** with no colored background. Tapping either the row or info opens a **full-screen exercise details page**, not a modal sheet.
- Full-screen details typography: no duplicate “Упражнение” subtitle; top “Информация” **16px**, exercise name **16px**, muscle/equipment tags **12px**; “Описание” **16px**, description body **14px**. Exercise list filter labels **14px**. List muscle/equipment tags use the original borderless format at **10px**.
- Exercise list and picker rows: show long **exercise names** and borderless **muscle/equipment tag lines** in up to **two lines** with natural wrapping and ellipsis only beyond the second line. Allow card height to grow; don't use horizontal tag scrolling or single-line `white-space: nowrap` in these rows.
- “Создать” opens a **separate full-screen editor**; top page title **16px**, field labels **12px**, action buttons “Отмена” / “Создать” **14px**. Hide the duplicate “Новое упражнение” heading and required-fields note entirely on this full-screen page; preserve required asterisks on inputs. Video separator “или” stays **10px**. Preserve photo/video inputs and edit/delete safety checks.
- The Base/My text switch has compact top spacing, with its active underline close to the text. Details place a video/animated GIF before the description, or show an outlined “Видео пока нет” placeholder when no media exists. Description starts at five lines and expands/collapses with “Подробнее” / “Скрыть”; additional technique sections remain accessible when expanded.
- Variation axes use **interactive segmented switches**, one value selected per axis. Selecting an option updates the description (selected configuration plus any authored option-specific text) and video (an option-specific `video_url` or signed `video_path`). When an alternate lacks its own video, show an explicit placeholder, not a generic clip falsely representing it. Existing string values remain supported; future `variation_axes[].options[]` may be objects with `{label, description?, video_url?, video_path?}`. No unverified instructional content or media is generated.
- The full-screen creation/editing form has **no enclosing box**: its `<form>` uses `display: contents` so inputs are direct items of the page layout, while retaining native submit/validation behavior. Do not replace this with a merely transparent card.
- Edit and delete remain available on the details page **for user-owned exercises only**; removal must check usage in training history and saved programs, preserving referenced data.
- Implementation: `src/components/TrainingExerciseBrowser.jsx`, `src/styles/exercises.css`; old `ExerciseLibraryPicker` stays available for workout/program exercise selection and **must not regress**.
- Regression test: `tests/training-exercise-browser.mjs`.

- Training → My Programs: the “Активные / Мои” switch uses the same spacing and active underline offsets as the “База / Мои упражнения” switch. Keep 12px column gap and list spacing, 32px minimum tab height, 4px bottom padding and 3px underline inset; the Create toolbar supplies the vertical space above.

### Shared exercise information and home carousel

- Home ad images slide horizontally as a continuous full-width track, with cloned end frames to avoid a reverse jump during wraparound. The pagination's active capsule animates across fixed-width dot slots; autoplay and touch swipes retain their behavior. Honour reduced-motion settings; no arrow buttons.
- While the advertising places are free, the three banners tell about the **biggest new things of the app** (#364): a card of the theme with the tag, the title, a line of text and the athlete of the exercise animations in circles, no drawn icons. The list is `HOME_BANNERS` in `src/lib/homeBanners.js`; it changes **only after the owner's «да»**, in the weekly round of [`docs/home-banners.md`](docs/home-banners.md). No small fixes on a banner. Check: `tests/home-news-banners.mjs`.
- An **active** workout exercise card does not render a prescription summary (e.g. “3×8, отдых 120 сек”). Do not remove prescribed reps from planned workout previews or stored set targets.
- Active workout set-entry columns have **one shared header per exercise**, never captions repeated above each set. The header adapts to what the two numbers of the exercise mean: «кг» / «кг/шт.» / «доп. кг» / «помощь, кг» and «повт.» / «сек» / «шаги». There is **one set row** for every exercise (`workout-session/SetRow.jsx`, #206): two fields saved as they are typed; the fields carry the same names as accessible labels; no header when there are no sets.
- The exercise info page opened from an active workout **reuses ExerciseDetailsContent** from Training → Exercises. Same title hierarchy, photo/video/GIF or outlined no-video block, tags, five-line description and “Подробнее / Скрыть”; same header styling. Keep the workout-native scrolling and rest-timer dock, and restore scroll position when closing it.

### Exercise catalog replacement

- The old shared catalog (legacy and V2) must be **retired, not deleted**. Program, scheduled-workout and performed-session foreign keys stay intact, as do the user's own exercises. No new program selections may surface retired shared records, including in historical browse mode and recent exercises.
- Rebuild list source: Google Sheet «GYM APP — Актуальная база упражнений V2 (109)», tabs «Упражнения (Ноги) список» (113 exercises) and «Упражнения (Грудь) список» (63 exercises). One exercise per populated name row. Store all three optional axis/option columns in `exercises.variation_axes` as structured JSON; no cross-product expansion. Rows without a numeric № still count. New rows use `source_sheet='Упражнения (Ноги) список'` and stable `canonical_key='rebuild_legs_<source_row>'`. Until technique is authored, keep them `legacy` rather than bypass the `published` validation gate.
- All 113 imported leg rows must load on client even if PostgREST caps a requested page at 50 or 100; paginate by the number actually received using an exact count, never stop early on a short server-capped page. Training → Exercises shows «Показано N из M упражнений» and a reset option for active filters. Both the Training details view and program picker exercise information use a top-level fullscreen React portal, not an overlay clipped inside the scrolling `.phone`; existing program/session exercise links remain intact.
- New base listings include only rebuilt sources, published active catalog items and the current user's own exercises. Old `retired` cards are excluded from all pickers, even when `includeLegacy` was set. Do not change or remove user program references.
- Each of the 113 new leg entries has ordered `muscle_tags` from the same Google Sheet's F:H columns (main tag first, up to two additional tags). Original sheet labels include the full posterior/anterior names; the UI uses user-approved **«ЗПП»** and **«ППБ»**, with filter choices «Ягодицы», «ЗПП», «ППБ», «Икроножные», «Приводящие». UI replaces the generic «Ноги» chip with all available groups in the exercise list and details; row chips scroll horizontally. Preserve `muscle_group='Ноги'` for broad filtering, user-owned and existing program data unchanged.
- Training → Exercises uses the same 40px icon-only **«Фильтры»** button; the panel has three **native dropdown lists** (not pill buttons): «Группа мышц», «Оборудование» and «Тип движения». Imported records retain `movement_type='Силовое'` for workout compatibility but use exact source column J `movement_filter_type` for filtering; derive a type from the name only for user/older records. All 176 sheet exercises must be accessible under «Все». Allow combining three filters, reset them, and indicate active selection without touching program/workout records.
- The exercise filters are **linked** in the order «Группа мышц» → «Оборудование» → «Тип движения» (#254): each list offers only the values that have exercises under the filters above it, and a choice that a change above leaves without exercises returns to «Все». The filters alone must never end in an empty list; do not show unavailable values as disabled and do not narrow a list by the filters below it. The program/workout exercise picker links its two filters the same way. Logic: `linkedExerciseFilters` in `src/lib/exerciseLibrary.js`; regression test: `tests/linked-exercise-filters.mjs`.
- A card with the switch **«Тренажер»** (the seated rows: crossover / cable row machine) is an exercise of **every machine the switch names** (#365): the filter «Оборудование» and the search list it under each, and the phrase «… в блочном тренажёре» finds it. Only that axis counts, never «Отягощение». Logic: `exerciseEquipmentChoices` in `src/lib/exerciseLibrary.js`; same regression test.
- The **«Ноги»** option is removed from the muscle-group **filter**, including for legacy personal exercises. Keep the internal `muscle_group='Ноги'` for backwards compatibility. User-created exercises can have one required primary plus up to two optional **distinct** additional muscle groups, stored in ordered `muscle_tags` and restored when edited.
- Both rebuilt source sheets have columns A:Q: equipment I, type of movement J, detailed exercise technique K, option descriptions L:N, and variation-specific technique changes O:Q. Leg: 113 descriptions, 129 axes, 310 variation descriptions and changes; chest: 63 descriptions, 70 axes, 158 variation descriptions and changes. Seven leg names changed but their UUIDs/canonical keys must remain. Never retire chest when re-running the leg seed. An apparatus variant can add its own `equipment_tag`; the list shows base plus default additional tag, and the information screen updates tags and descriptions when the variation changes. Keep the original borderless text tags in list cards.
- Source snapshot: `data/exercise-catalog/rebuilt-legs-from-sheet.json`.

### Classic exercises (#275)

- The well-known basics carry a **star after the name** in Training → Exercises and in the exercise picker. The list was agreed with the owner by name (64 of 344) and lives in `CLASSIC_EXERCISE_ROWS` of `src/lib/exerciseLibrary.js` by `canonical_key`; do not add or remove a star without the owner. An own exercise is never classic. The name of a classic exercise is shown **whole**, without the two-line clamp of the other rows, so its star is never cut off.
- **«Классика»** is a 38px button with a word (12px), beside the «Фильтры» icon in Training → Exercises and on its own line under the two filters of the picker; not a switch inside the filter panel. It stands above the linked filters (#254): with it on they offer only what the classics have, and the filters never end in an empty list. A list without classics («Мои упражнения») has no button.
- Code: `src/components/ClassicExerciseMark.jsx`, `src/styles/exercises.css`. Regression test: `tests/classic-exercises.mjs`; the tester walks it as path «У8».

### Exercise parameters (#180, #184, #187, #226, #234, #239, #285)

- A machine's characteristics are the seat, the back and the foot support; **a handle is never one**. An exercise at a crossover or a free cable has **no «Тренажёр» line** (`cableStationExercises`). The machine form ends with **«+ Новая характеристика»**: rows of «Название» / «Значение» under captions (no placeholders), kept with the machine, never part of a set's key.
- **How many arms or legs work is in the exercise's name, never a setting or a switch.** A card that asked it has a pair «… в одну руку» / «… на одной ноге» as its own row (`src/lib/exerciseLimbSplit.js`); the card plays the clips of both, the pair of one. Do not add such an axis to a card; add a pair.
- **An axis with one option is no choice**: it is neither shown nor asked (`always` in `src/lib/catalogAxesNotAsked.js`), and its clip, text and equipment tag stay with the card. A person's own exercise asks no settings.
- **An exercise is not named after a make of machines**: «… в рычажном тренажёре», never «… в Hammer». The equipment tag «Рычажный тренажёр (Hammer)», the technique texts and the machines people name themselves keep the word (the owner's decision). Regression test: `tests/exercise-names-without-hammer-db.mjs`.
- Nothing may be lost when a switch goes: every clip and every option stays reachable. Details: `docs/design-system.md`, «Exercise parameters, checked over the whole base». Regression tests: `tests/exercise-limb-split.mjs`, `tests/machine-custom-characteristics.mjs`.

### «Снаряд» (#178)

- **What an exercise is done with is a setting, not a part of its name.** The cards that differ only by the implement stay in the base (their clips, technique, machines, measure and results are bound to the card) but carry **one name**, the movement's («Румынская тяга»), and are shown as **one exercise**: one row in Training → Exercises and in the picker, the counter counts movements. The list: `IMPLEMENT_FAMILIES` in `src/lib/exerciseImplements.js`. A new card that differs from another only by the implement goes into that list, never into the name.
- «Настройки выполнения» ask **«Снаряд» first**, a native list without «Не выбрано». Another implement moves the exercise to the card of that implement: plan, note and done sets stay, the other settings start again; in a program's workout the program and its workouts not yet started follow. The line under the name says the implement first. The program editor and the information screen have the same choice.
- **Statistics and records count a movement as one exercise**, whatever it was done with, under the movement's name (owner's decision, December 2026; `movementKeyOf`, `movementExerciseIds`). «История» of a card and the hints of the last time stay those of the implement in hand. Stored sets keep their `exercise_id`.
- Do not key logic on an exercise's name; use `canonical_key`, `equipment` or the list above. Details: `docs/design-system.md`, «„Снаряд“ is a setting of the exercise». Regression tests: `tests/exercise-implements.mjs`, `tests/exercise-implement-choice-db.mjs`.

### Workout settings (#255)

- A running workout has a **gear** in the right place of its header (same 32px look as «Назад»), opening the bottom sheet **«Настройки тренировки»** with two switches: **«Тренажёр»** and **«Как выполняю»**. They hide these memo lines in every exercise card, alone or in a superset; both are on by default and the choice stays on the device (`gym-workout-card-lines-v1`). Caption and hints **12px**, row titles **14px**.
- In a superset **one** line parts the members from «Круг 1» (2px, `--ink` at 30%); the last member's memo has no bottom line, so there is never a double stripe.
- Hiding is display only: the machine and grip of the last workout are still carried in and recorded on the exercise card of the workout. Regression test: `tests/workout-card-lines.mjs`.

### Replacing an exercise (#202, #279, #281)

- «Заменить упражнение» exists **only in a running workout**. Its sheet opens on the tab **«Подходящие»** (a plain list: no search, filters or «Создать своё упражнение»); the whole base is the second tab **«Все упражнения»**. No tabs when nothing suits. Tabs **14px**, 32px high; the name of the replaced exercise stands under the heading.
- Stand-ins are exercises of the same **main** muscle, never of another part of the body. Order: same type of movement → already done by the person → classic → shared additional muscles → the alphabet. Nothing is hidden or marked by equipment: the app has no list of a gym's equipment (owner's decision, December 2026).
- After a replacement the sheet shows **«Предыдущее упражнение»** with the button **«Вернуть»** (38px). It goes **one step back** (owner's decision, December 2026): the exercise that stood there just before returns with its plan, note and settings, and the one before it is offered next (`workout_session_exercises.replaced_from`, nested). Entered sets are never touched by a replacement or a return.
- Logic: `src/lib/exerciseReplacement.js`. Regression tests: `tests/exercise-replacement.mjs`, `tests/exercise-replacement-db.mjs`.

### Starting a workout while another one runs

- «Начать» that the server refuses because another workout runs opens the sheet **«Уже идёт другая тренировка»**, on the first look at the plan and after «Перенести на сегодня» alike: «Перейти к текущей тренировке» or «Завершить её и начать эту». The running workout is **never «Пропущена»**: with a set marked ✓ it is finished as by «Завершить», without one it goes back to the plan (#293); an empty one-off workout has no plan and is finished. The one line of the sheet says which. «×» changes nothing. No captions under the buttons.
- Logic: `finishOrReturnToPlan` in `src/lib/workoutSessions.js` (shared with «Сделать сегодня») and `useWorkoutStart.js`, sheet: `AnotherWorkoutChoice.jsx`, both in `src/components/workout-session/`. Regression tests: `tests/another-workout-choice.mjs`, journey Т29.

### ✓ on an empty set (#289)

- ✓ on a set with empty cells **records what they show in grey**: last time's weight and reps, or the planned reps when there is no last time. A typed value is never replaced.
- Only a set with nothing to record is refused, and it says so **in its own row**: the pale red plate of an unsaved set (`.unfilled`), ✓ unchanged, **no words in the footer or under the row**. Typing takes the mark off.
- Logic: `fillEmptyFromHints` in `src/lib/previousWorkoutHints.js`; styles: `src/styles/workout.css`. Regression test: `tests/workout-set-unfilled.mjs`.

### Working without a network (#207, part 1)

- The app opens without a network: `public/sw.js` keeps the files of its build, whole or not at all; the page comes from the network first, so a new version is never hidden. Do not answer `version.json` or `sw.js` from a cache, and keep the first line of `public/sw.js` (`const SHELL = …`): the build fills it.
- Readings answered by the server are kept per person (`src/lib/offlineReads.js`) and shown without a network; a signed-in person sees «Главная», never the sign-in form or «Нет связи с сервером». Signing out forgets what was kept.
- **«Нет сети»** is a crossed cloud and the words at the top centre, 12px in the text colour, **without a plate** (the owner's decision), shown while kept data is on the screen. It takes no taps and must not lie on a title or a tile: a new root screen without a top bar joins the list in `src/styles/app.css`.
- Changes made without a network are still refused by their forms (part 2 is not built). Regression tests: `tests/offline-shell.mjs`, `tests/offline-reads.mjs`, `tests/offline-shell-browser.mjs`.

### Completed workout results

- The completed workout **tonnage** totals the completed **working** sets (owner's decision, December 2026, #206): a lifted weight × reps, a weight **added** to the body × reps, and a weight × **steps** count; the **help** of a machine, **seconds**, own weight alone, cardio and distance do not. Do not infer body mass or multiply per-implement weights without an explicit separate metric. Exclude warmups. Use the same total for the on-screen card, share text, «Главная» and Statistics.
- What the two numbers of a set mean is told **only** by `src/lib/setResult.js` (`readSet(set, exercise)`): weight `lifted` / `added` / `assistance`, amount `reps` / `seconds` / `steps`, by the exercise (its contract first, then the equipment). A set is stored **only** in the columns `weight` and `reps` (#206); `result_v2` is the archive of the former second format, kept in the database and neither read nor written by the app. The captions over the fields use the same rules. Never read `weight` and `reps` of a recorded set for a total, a record or a text without it; a request behind such a reader asks for `EXERCISE_KIND_COLUMNS`. Regression test: `tests/set-result.mjs`.
- The completed workout screen has **no “Результаты по типам нагрузки” section**. Its unified result list uses **every exercise actually stored in the finished session**, including ones added mid-workout (session-only or program scope). Show the best completed set by the rule of its kind first, in its own words: «40 кг × 8», «+10 кг × 8», «8 повт.», «помощь 20 кг × 6», «45 сек», «10 кг × 24 шага». If saved numbers exist in a not-yet-checked set, show the saved values with “(не отмечен)” instead of a misleading “—”, without marking that set completed, including it in tonnage, or awarding records. A truly empty or merely prefilled planned set still shows “—”. Keep result editing and underlying data intact.
- **A record (the cup) is given to every kind of result**, compared only with the completed working sets of the same kind of the same exercise, its old cards included (owner's decision, December 2026, #206). Weight × reps: the bigger weight × (1 + reps / 30). Added weight: the bigger addition, then more reps; own weight: more reps. Help: **less** help, then more reps. Seconds: longer, then the heavier weight. Steps: heavier, then more steps. The first result of a kind is a record; cardio and distance have none.
- In the completed workout editor, every set has an explicit **«Выполнен» checkbox**, including saved but previously unchecked sets. Never derive completion from typed repetitions in retrospective editing. Validate required data before marking complete, preserve the recorded numbers, name the two fields by the exercise as the running workout does («Помощь, кг», «Секунды», «Шаги»), and reload the session to refresh tonnage and results. Regression tests: `tests/completed-workout-tonnage.mjs` and `tests/completed-workout-editor-completion.mjs`.

### Statistics and best set

- «Тоннаж», the averages, «Силовые показатели» (e1RM) and «Лучший подход» of the exercise history count completed **working** sets through `src/lib/setResult.js`, by the weight as recorded, never doubled per implement. Tonnage follows the rule of the completed workout; e1RM is of a **lifted weight × reps** only; «Лучший подход» follows the record rule of its kind, the kind of the open card. «Результаты по типам нагрузки» on the Statistics screen lists only the results these do not count.
- A retired card and the rebuilt card it is mapped to (`src/lib/exercisePredecessors.js`) are **one exercise** in statistics, under the rebuilt card's name, once the rebuilt one has been performed. Stored records keep their `exercise_id`. Regression test: `tests/statistics-joined-exercises.mjs`.
- ‹ and › of the period move it by exactly one month or year on any day (`shiftPeriod`). «Тоннаж по тренировкам» draws a bar a workout over its own date, on a scale that starts at zero (`src/lib/statisticsVolumeChart.js`). Progress photos have **no limit** (#204, owner's decision of 24 December 2026): no offer to replace and no dropped photo; the card «Три одинаковых ракурса» uses shades of `--surface`, not white, so it stays readable in the dark theme (`src/styles/statistics.css`). Workouts that did not load are a message with «Повторить» in «Избранное», never «Тренировок 0». Regression test: `tests/statistics-period-chart-photos.mjs`.

### Statistics screen and its exchange with the server (#205, #211)

- «Статистика» is **one component** (`src/components/StatisticsScreen.jsx`) with parts by meaning in `src/components/statistics/`. Do not bring back a wrapper screen or a numbered version.
- Measurements, photos and hearts are exchanged by `src/lib/statisticsCloudSync.js` **without timers**: sent at once, read when the screen opens, on a return to the app, when the network returns and on a pull down. Changes go record by record and wait in `gym-statistics-unsent-v1` until the server confirms them; never send a whole list as «the truth» and never delete on the server what this phone has not read. Regression test: `tests/statistics-cloud-sync.mjs`.

### Progress photos (#204)

- A progress photo is a **file** of the private bucket `progress-photos` (`<user_id>/<file>`); its row in `user_statistics_photos` keeps `image_path`. Never write a picture into `image_data` or into `localStorage`, and never read the pictures of all photos in one request: the list is read without them.
- The phone keeps pictures in IndexedDB through `src/lib/progressPhotoFiles.js`; the screen shows a photo through `ProgressPhoto` only. A file is sent before its row, so a row never names a file that is not there.
- `image_data` holds the photos saved before #204 until the app of their owner moves them; do not drop the column or clear it by a migration without the owner's word.
- There is **no limit of photos**. The list of photos is read from the server whole, page by page (`everyRow`): a list read short would make photos look deleted and their files look stray. Do not read it with one unpaged request.
- A new bucket for a person's files goes into `USER_STORAGE_BUCKETS` of `supabase/functions/delete-account` and into the tester's server (`tests/smoke/backend.mjs`).
- Regression tests: `tests/progress-photos-storage.mjs`, `tests/statistics-cloud-sync.mjs`.

### Home typography and drawer

- Calendar month/year **20px**; weekdays **12px**. Summary labels **12px without caps**; workout name **16px** (down to 14px only when the word is too long); calorie number and empty-state headings **16px**; macro labels **12px** and values alongside on the **same line** (including narrow screens). No exercise count under the workout name. The planned workout button says **«Начать»**, active workout **«Продолжить»**; skipped, completed and recovery workflows retain their original semantics.
- Calendar workout indicator dots sit **2px below the selected day's 31px circular badge** in the 39px grid cell; ordinary and selected workout days share the same dot offset. The dot remains visible in light and dark themes.
- Home edit sheet: no upper caption; heading **16px**, workout name **16px**, errors **12px**. The new date is one row «Сегодня» / «Завтра» / «Другое» at **14px**; **no helper text** and no transfer-option descriptions in either step (#293). Drawer: heading **16px**, menu items **16px**, no name/profile row. The root bottom navigation is **not rendered while the home drawer is open** and returns on close. All five navigation labels are **10px**, including at narrow widths.
- UI contract: tests/home-typography-refresh.mjs.

### Moving a workout to another date (#292)

- «График» → «Перенести на другую дату»: the date first, then the question «Что подвинуть на …?» with «Только эту тренировку» and «Эту и все оставшиеся». The date alone moves nothing; the choices have no captions.
- «Только эту тренировку» (in «График» and in the home pencil sheet) moves that workout alone to any day from today on: it steps over the workouts it passes, they keep their dates. Do not bring back the limit «не позже следующей тренировки».
- After a move the message of the order changes offers «Вернуть» for 10 seconds.
- Logic: `moveWorkoutToDate` in `src/lib/scheduledWorkoutControls.js`; checks: `tests/single-workout-date-move-db.mjs`, journey П11.

### Bottom navigation — binding design contract

- Order: **Главная → Тренировки → Статистика → Питание → Спортпит**.
- All five buttons use identical icon/label sizing and active-state rules.
  **No raised home icon or circular border.**
- Active highlight: an inset **radial gradient**, stronger in the center,
  gradually fading to transparent at the edges; it **must not touch the edges**
  of the shared bottom navigation panel.
- The CSS source is `src/styles/training.css`.
  Do not replace the gradient with a solid active-item background.

### Sections loaded on demand (#212)

- The start file holds «Главная», «Тренировки» and the running workout. `AccountScreen`, `CreateProgramScreen`, `MenuScreens`, `NutritionScreen`, `SettingsScreen`, `SportPitScreen` and `StatisticsScreen` are loaded on demand through `onDemand` (`src/lib/onDemandSection.jsx`): **never import them statically** from a file the app starts with.
- Their styles stay in the start file: every sheet is in the one list `src/styles/index.js`, and a screen imports no `.css` of its own. A sheet that arrived with a section would load after `type-scale.css` and `control-sizes.css` and override them.
- While the file is on its way: «Загружаем раздел…» (14px). Not arrived: «Раздел не загрузился» (16px), «Проверьте интернет и повторите.» (14px), «Повторить» (38px). This screen must not use `.app-error-screen`: the tester stops a deploy on that class.
- Regression test: `tests/on-demand-sections.mjs`; the tester's journey «М23».

## Layout and interaction baseline

- Mobile canvas max width **430px**, horizontal inset **18px**
  (adapt at narrow widths); spacing increments **4/8/12/16/20/24/32px**.
- Standard card rounding **24px**, buttons **12px**, icons and fields **10px**.
  Use existing `--space-*`, `--radius-*`, `--card-pad` tokens.
- When text can be long: `min-width:0`, wrapping or deliberate line clamp,
  and clearance for adjoining action icons. Do not hide meaningful text by
  layering an overlay on top.
- Preserve product flows, user data, persistence, screen/scroll state,
  and existing mobile interactions. Make the smallest scoped change.
- Inspect the actual React components and **CSS load order** before changing
  behavior or typography. Prefer targeted selectors rather than global
  overrides that change unrelated screens.
- Keep UI checks current. Run CI tests + build, and verify GitHub Pages
  deployment before claiming the update is published.
- The tester (`tests/smoke`) walks scenarios in a headless browser before a
  deploy — **only those the change concerns**, never all of them after every
  change (the owner's rule). `node tests/smoke/run.mjs --changed <base>` picks
  them by the map `tests/smoke/relevance.json`: the files of the app a
  scenario ran, the classes on its screens, the tables and server functions it
  reached. After writing or rewriting a scenario run
  `node tests/smoke/run.mjs --map` and commit the map
  (`tests/smoke-relevance.mjs` fails otherwise). The tester stops a deploy on a white screen,
  «Что-то пошло не так», a missing, disabled or covered button, or a console
  error. A new screen or flow gets a scenario in `tests/smoke/scenarios.mjs`;
  a scenario that fails is fixed in the app, not removed.
- The tester also walks **the paths of a real person**
  (`tests/smoke/journeys/`, one file a section of the list): a new account, the whole task with taps and
  typing only, the result checked on the other screens, after a reload and in
  the database. They run on the tester's own copy of the server
  (`tests/smoke/database.mjs`, `backend.mjs`), never on the real one.
  [`docs/user-journeys.md`](docs/user-journeys.md) lists every path a person
  can take; a feature that adds or changes a path updates the list, and a
  walked path is ticked there. Do not replace a journey with a check of one
  function, and do not point a journey at the stub of Supabase. Adjust tests when
  design contracts intentionally change; never delete useful coverage
  merely to make CI green.

## Linting (ESLint)

- `pnpm lint` (ESLint, `eslint.config.js`) checks `src`, `public/sw.js` and the
  config files; the CI step «Lint» stops a deploy on any error. Details:
  [`docs/linting.md`](docs/linting.md).
- The rules of hooks, the React Compiler checks and `exhaustive-deps` are
  errors, and **nothing is put off**: the list of old findings
  (`eslint-suppressions.json`) was fixed and removed in #296 and does not come
  back (no `--suppress-all`). Fix a new error, or disable that one line with
  `-- <reason>`.
- State that follows a prop or a request is reset while rendering with
  `useChanged` (`src/lib/useChanged.js`), not in an effect; an effect that
  needs the latest value without starting over reads it through
  `useEffectEvent`; a `.jsx` file exports components only.
