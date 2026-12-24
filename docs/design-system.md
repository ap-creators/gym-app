# Gym App design system

Status: active app-wide UI contract. `src/design-system.css` defines shared tokens; `src/design-system-audit.css` and `src/ui-layout-audit.css` are loaded after it to normalize legacy surfaces and mobile layout edge cases.

This file is the source-of-truth companion to `src/design-system.css`. New screens should reuse these tokens rather than introduce one-off dimensions.

## Layout
- Mobile canvas: max 430px.
- Horizontal page inset: 18px (16px on <=370px).
- Spacing scale: 4, 8, 12, 16, 20, 24, 32px.
- Default card gap: 12px; section gap: 24px; card padding: 18px.

## Typography — one scale for the whole app (December 2026)
Single UI family: **Inter**, Arial fallback. The owner chose four sizes after a measurement of 24 screens found over twenty, from 6.5 to 32px.

| Size | Token | Use |
| --- | --- | --- |
| **20px** / 26 | `--text-h1` | The main thing on a screen: workout, recipe or program name, month, big numbers |
| **16px** / 21 | `--text-h3` | Headings of screens, cards and sheets, exercise names |
| **14px** / 20 | `--text-body` | Text, fields, main buttons |
| **12px** / 16 | `--text-caption` | Captions, tags, other buttons |

- 10px is left only to the five labels of the bottom navigation: a larger one does not fit a fifth of a phone.
- Labels are written as sentences, never in forced capitals; text is never justified; the heaviest weight is 700.
- `--gym-type-*`, `--text-display`, `--text-h2` and `--text-micro` are kept as aliases for existing styles.
- `src/type-scale.css` is loaded last but one. Sizes named in the older sections below are history where they differ.

## Controls — two heights (December 2026)
- **38px**, corner 12: every button with a word outside an exercise card, the main ones included. Main buttons are 14/600, the others 12/600.
- **32px**, corner 10: icons, the small buttons of cards and every field (sets, notes, forms, search).
- An icon that stands alone (back, menu, profile, arrows, close) keeps a 44px area for the finger through `::after`; the picture stays 32.
- Not buttons in this sense: the 72px section tiles, list rows, switches, the bottom navigation, multi-line text.
- Tokens `--control-button` and `--control-small`; rules in `src/control-sizes.css`, loaded last. Check: `tests/app-type-and-control-sizes.mjs` (`test:ui-audit`) reads every stylesheet.

## Exercise card and the fields of a set (December 2026)
- Order: name, machine and settings, sets, the note in full width, then «+ Подход», «+ Разминка», «История». The card has no button for past notes.
- A set always has two fields, the weight on the left and the amount on the right. Captions are one short word, 12/16 500, never wrapped or cut, also with «lbs» at 320px: «кг»; «кг/шт.» for dumbbells and kettlebells; «доп. кг» for own weight; «помощь, кг» for a counterweight; then «повт.», «сек» for holds, «шаги» for walking lunges and the farmer walk.
- A set names no side: one side is done, then the other, with the same reps. A hold takes an extra weight. The database accepts both since `20261217150000_two_field_sets.sql`; recorded sets keep their side.
- Exercises with a measurement contract are told by it, the others by equipment and movement type. Dumbbell exercises of the rebuilt base say «кг»: it is not known whether one or two are counted.
- «История» shows the note of a workout under its results, two lines of it; a tap opens it whole. The table still never scrolls: it gives up its oldest rows.
- The footer of a running workout has two equal buttons, «Пауза» and «Завершить».
- Logic: `src/lib/setCaptions.js`. Checks: `tests/set-captions.mjs`, `tests/workout-exercise-history.mjs`. On the active workout stand: `&contract=1&captions=1&exercises=9`, `&previous=1`.

### Training: Recommendations + Catalog — exact text sizes

| Element | Font size |
| --- | --- |
| Top navigation labels “Рекомендации”, “Каталог” and peers | **12px** |
| Search | 14px |
| Toolbar “Создать” and sort options | 12px |
| Recommendations “Пока пусто” | 16px |
| Recommendations empty-state description | 12px |
| Catalog program title | 14px |
| Program card tags (place, duration, type etc.) | 12px |
| Catalog empty-state explanation | 12px |
| Filter headings “Место”, “Направление”, “Уровень” | 14px, sentence case, never uppercase |
| Filter option pills (Все, Силовой etc.) | 12px |
| Filter reset button | 12px |

Rules are implemented in `src/training-catalog-standards.css`, imported after other style sheets in `src/main.jsx`. Matching regression assertions live in `tests/training-typography-standard.mjs`.

### Training → Exercises — unified Base / My catalog

- Adopted catalog programs retain source_catalog_program_id and normally have no own Storage cover_path. Cards under Active, full program details and completed history resolve the cover from the published catalog's verified static asset, while an explicit uploaded cover takes precedence. Existing adopted programs require no database changes.
- The former separate “Мои упражнения” upper tab was removed. The single “Упражнения” tab contains a two-way text switcher **База / Мои упражнения**.
- Search bar is followed by a single compact row containing **Группа мышц**, **Оборудование** and the same outlined **+ Создать** button used for creating a training program. Filter values use **10px**, labels use **12px**. Keep the three controls on one line on mobile.
- Exercises are displayed in standard horizontal list cards. There is **no right chevron**. The circled **i** icon has no surrounding tile/background. Tapping the row or the i icon opens the full-screen details screen, not a bottom sheet.
- Both filters have **12px selected values**; the Base/My switch uses reduced upper spacing and a close underline.
- The exercise detail screen displays video/animated GIF or an outlined **«Видео пока нет»** placeholder above the description. Description initially shows at most **five lines**; **«Подробнее» / «Скрыть»** controls the rest, including additional technique sections.
- Details: eyebrow **«Упражнение» 16px**, not uppercase; exercise title **14px**; muscle/equipment tags **12px**; **«Описание» 16px**; description/technique text **14px**. Existing photos, videos and long-form technique remain accessible.
- Creation and editing use a standalone full-height screen with a back arrow. The standalone form has **no enclosing layout block** (`display: contents`, native form semantics retained). The screen title is **20px**, field labels **16px**, and “Отмена” / “Создать” actions **14px**. The redundant **«Новое упражнение»** heading and **«Обязательные поля отмечены *»** note are hidden on this page; required field asterisks remain. Video-divider **«или»** stays **10px**.
- Owner-only edit/delete actions remain on the detail screen; deletion still safeguards exercises used in programs and workout history. The library picker in the workout editor is intentionally separate and continues to support multi-selection.
- Source files: `src/components/TrainingExerciseBrowser.jsx`, `src/training-exercise-browser.css`; checks: `tests/training-exercise-browser.mjs`.

### Bottom navigation
Five equal-sized buttons, from left to right: **Главная → Тренировки → Статистика → Питание → Спортпит**. No raised or outlined central icon. The active section uses an **inset radial gradient** fading from stronger center color to transparent outer edges, with room between the highlight and outer dock border. Preserve this effect; do not substitute a solid block. On the dark theme the glow is a dimmed `--ink` (see “Active section highlight on the dark theme”).

## Components
- Radii: 10px icon and field, 12px button, 24px card, 28px hero.
- Buttons 38px, icons and fields 32px: see «Controls».
- Catalog images: 96x96px.
- Visual section tabs: 72x72px icon tile.
- Bottom navigation: 72px high, 24px icons, 10px labels.
- Use the neutral surface/background/ink palette already defined in `styles.css`; semantic color is reserved for status/warning/error/success.

## Rules
1. Do not add a new font size, radius or page inset without first checking existing tokens.
2. Root screens use a section title + visual navigation where needed; detail screens use one centered nested topbar and do not repeat the parent section navigation.
3. Lists in catalog-style screens use the same image/card geometry.
4. Forms use consistent 50px controls and labels.
5. Active workout may hide bottom navigation; ordinary detail screens keep app navigation according to their current product flow.
6. All interactive elements need visible focus and reduced-motion support.


## Date and period labels
- Date/day badges must size from content and stay within the parent container.
- Do not use fixed widths for variable-length dates.
- Prefer `min-width: 0`, `max-width: 100%` and wrapping over clipping or ellipsis when the full date is important.
- Program schedule/detail day badges share the same compact geometry: minimum height 34px, small radius and content-sized width.
- Period labels in statistics may wrap on narrow screens; they must not overflow the period selector.
- Date rows must reserve a fixed area only for controls/icons, while the date text remains flexible.

## Layout resilience
- Any flex/grid child containing user or database text should use `min-width: 0`.
- Long exercise/program names use `overflow-wrap: anywhere` instead of forcing horizontal page overflow. Exception: the workout title on the home screen keeps its words whole and shrinks instead (see «Home daily summary», #74).
- Variable-content cards use `min-height` rather than fixed `height`.
- Do not repair overlaps by adding arbitrary `z-index` or hiding overflow; fix the grid/flex sizing and spacing.

## Supplement detail page
- The original full-width media block is **230px high** (`--detail-hero-image-height`) and **24px radius** (`--sportpit-photo-radius`). Keep its dimensions when changing the image.
- Photos keep their original aspect ratio and touch whichever pair of edges (top/bottom or left/right) fits first. Missing side bands are synthesized from blurred edge strips of **the same image** in `src/lib/supplementPhotoEnhancement.js`; the subject is not cropped.
- The catalog thumbnail and product detail must show the **same central photo**: `item.image_url` if supplied, otherwise `SPORTPIT_IMAGES[item.slug]`. The detail version synthesizes side textures from that photo only and applies gentle sharpening. This is deterministic compositing, **not AI generative outpainting**; high-quality originals are still needed for truly sharp detail.
- Detail screens use 18px page gutters (16px on narrow viewports), 8px / 12px / 16px spacing steps, H1 28/32, H2 20/24, body 14/20, captions 12/16, and card radius 24px / padding 18px.
- The supplement product page hides the bottom navigation and exposes the catalog underneath the page during a right-edge swipe-back gesture.
- A back swipe begins within 48px of the **left** edge, tracks finger movement 1:1, springs back when cancelled, and completes smoothly when released beyond the completion threshold. Modal dialogs are never bypassed by the gesture.

- Sportpit detail top bar shows the **individual supplement title**, centered alongside the `i` disclaimer control; do not display the generic "СпортПит" title there or duplicate the supplement title below the image.
- The detailed category label (e.g. "Белковая добавка") is hidden; the first text under the hero image is the description.
- Text in the product description, recommendation paragraphs, composition rows, warning copy and informational notes is justified (`text-align: justify`), with automatic hyphenation where supported.

## Typography and spacing — sportpit detail (current)
- Family: **Inter**, fallbacks Arial/sans-serif.
- Product title in topbar: **28px / 32px**, weight **700** (H1, enlarged from 18px). It may wrap at word boundaries but cannot break words with hyphens.
- Section headings: **20px / 24px**, weight **700**; description, recommendations and composition: **14px / 20px**, weight **400**, muted color.
- Secondary captions and notices: **12px / 16px**, weight **500**. Info icon: **12px** in a **22×22px** circle.
- Page horizontal padding: **18px** (16px on narrow screens); between sections: **16px**; below heading: **12px**; text group spacing: **8px**.
- Sportpit cards: **16px** inner padding (`--sportpit-card-padding`), **24px** rounding, 12px between independent card items.
- Photo container: **230px** high with **24px** rounding. The photo fits its full height or width without cropping, while remaining margins are filled from its own border textures. Rendering is up to **2× device resolution** with light edge sharpening; native detail cannot be restored from the original 128×128px sources.
- Composition format: heading → **1px divider** → bulleted list; **12px** between divider and bullet content; **8px** between bullet items; matching body font/color/line-height of recommendations.
- Justified body text has **no automatic hyphenation** (`hyphens:none`); natural wrapping between whole words remains enabled.

## Pull-to-refresh gesture
- Starts only when the active page is scrolled to the top; swipe-back has priority within the leftmost 50px, and modals are excluded.
- Dragging down gradually reveals the loading wheel; a strong **150px downward gesture** is required to refresh. A shorter pull cancels, without reloading.
- Refresh remounts ordinary non-workout pages to fetch current data; supplement details stay open while catalog entries are refetched. Active workout screens are excluded to avoid resetting in-progress sets.

## Sportpit 2026-11-01 refinements
- Above the search field, show one compact neutral disclaimer strip with an outlined information icon; match the catalog UI reference and avoid a second advisory block below the search.
- During pull-to-refresh, the **entire active screen moves down with the finger** with resistance until 104px. Beyond 150px of actual gesture travel, releasing holds the screen at 76px while refresh runs, then springs back. Short pulls spring back without refreshing.

## Generated sportpit image assets
- Image pipeline: use the original photo in the detail and the corresponding thumbnail of the **same photograph** in the catalog. The browser chooses `public/assets/sportpit/hero/<slug>.webp` or `.../thumbnail/<slug>.webp`.
- Supported slugs: `protein`, `gainer`, `creatine`, `bcaa`, `omega3`, `vitamins`. Product records are still controlled by Supabase; adding an asset never invents a catalog record.
- All **18 binary WebP images are committed in the repository** under `public/assets/sportpit/{hero,square,thumbnail}/`. Each of six categories has a 1200×700 hero, 1024×1024 square and 256×256 thumbnail. If a generated asset fails, the UI falls back to the current Supabase image and then the bundled backup image.
- Generated asset archive: `gym_sportpit_generated_assets.zip` has high-resolution 1024×1024 originals, 1200×700 hero variants and 256×256 thumbnails. Paths inside that archive are relative to `public/assets/sportpit/`.

## November 2026: stable refresh and expandable sportpit disclaimer
- During touch dragging the page offset is held in `html.gym-pull-active` and `--gym-pull-offset`, so content can remount without resetting its vertical position. Touch updates are coalesced with `requestAnimationFrame`; no `position:relative` flip occurs during dragging.
- After release beyond 150px, the page remains at 76px until the refresh promise finishes; the loading indicator has highest app `z-index` and stays above the page. Only after completion does the page animate back over 300ms.
- Sportpit refresh waits for the actual catalog fetch's completion event, with a bounded failsafe. Other screens use a minimum loading interval.
- Sportpit's introductory disclaimer shows exactly two lines by default using line clamp. The user can expand it with “еще” and collapse it using “скрыть”; the control is focusable and exposes `aria-expanded`.
- Nutrition bottom navigation icon: the knife blade points left, toward the fork.

## Refinement: two distinct photo formats, fixed refresh label, inline disclaimer
- Sportpit cover cards use the 1024×1024 `square` photo; the individual supplement page uses the 1200×700 `hero` photo in a full-width, 230px-tall, 24px-radius frame.
- Generated high-resolution hero images display directly with `object-fit:cover`, without lower-quality canvas repainting; only legacy fallback images use the image-extension compositor.
- In the collapsed sportpit disclaimer the text and “еще” button fit **together** within exactly two 16px lines. The expansion button overlays the end of line two. Expanded “скрыть” stays beneath the full text.
- The refresh indicator always reads “Обновление”; gesture-driven transforms update once per animation frame directly (without a React render on each touch move). CSS transition applies only to the release/return animation.
- The nutrition icon knife is moved 1.25 icon units farther from the fork, keeping its blade pointed toward the fork.

## 2026-11-01 — Seamless supplement photography replacement
- Replaced all 18 binary WebP assets for six categories with new generated photographs, not edge-blurred enlargements of the old pictures.
- Each category has a **1200×700** seamless wide `hero` (detail), a matching **1024×1024** `square` (catalog cover), and a **256×256** `thumbnail`. Cover and detail depict the same updated product artwork.
- All photo files reside at `public/assets/sportpit/{hero,square,thumbnail}/<slug>.webp`; they are committed as Git binary blobs and checked by the photo asset CI audit.
- The rendered URLs include `?v=20261101-seamless` to prevent browsers/CDNs from reusing the previously cached photos.

## Nutrition: standardizing the three tabs
- Preserve one root screen title “Питание” and the three navigation tabs. Remove all repeated calculator headings/eyebrows and introductory copy below the tabs; the tab label “Калькулятор КБЖУ” remains for navigation.
- “Рецепты” and “Готовые рационы” start directly with catalog filters and favorites controls. Remove the duplicated “Каталог” / “Избранное” eyebrow, section heading, and item-count pill; **do not** remove navigation labels, favorites filtering, results or empty states.
- `src/nutrition-standard.css` is the final scoped typography and spacing layer for nutrition, loaded after shared style audits. It reuses the tokens in `src/design-system.css` for the calculator, catalogs, recipe details and meal-plan details.
- Typography: H1 **28/32** bold, H2 **20/24** bold, catalog item titles **16/21** semibold, regular text **14/20**, labels/captions **12/16**, micro tags **10/13**. Tab labels follow the established **11/14** compact navigation standard.
- Spacing: page inset **18px** (small screen adaptation is in shared styles), subview/content sections **16px**, lists **12px**, card padding **18px**, form label/input spacing **8px**, calculator controls **50px** tall, card radius **24px**.

## Root header → first content block: Nutrition and SportPit
- Both root screens render the same `RootSectionHeader` component: identical top/bottom padding and title typography.
- The first content block begins **8px below the shared header boundary** via `--space-2`, enforced by `.root-section-header + .nutrition-content` and `.root-section-header + .sportpit-content`.
- The Nutrition visual-tabs strip has **0px top padding**; its first icon tiles align vertically with the top of the SportPit disclaimer card. Bottom padding of the tabs remains **8px**.
- The calculator begins immediately with the “Ваши данные” card under the navigation strip; it has no duplicate “Калькулятор КБЖУ” heading in the content area.

## November 2026 — Refresh without losing the open page
- A pull-to-refresh **never remounts root views** using `key={pullRefreshKey}`. Instead, the current component receives `refreshKey` and re-fetches data inside effects. Active tabs, filters, selected date, open recipe and meal-plan detail, workout program detail, and ongoing local form state remain intact.
- On Nutrition: recipe and meal-plan list effects respond to `refreshKey` without clearing already visible entries. Nutrition sends `gym-nutrition-refresh-complete` when the relevant tab's query ends. An open plan's meal details reload in place.
- Training programs, Statistics, Home calendar, Settings and Account avatar reload using `refreshKey` without replacing the current component.
- SportPit retains its existing non-remounting refresh behavior.

## November 2026 — Local photography for Recipes and Meal Plans
- All **16 distinct existing Unsplash photo IDs** in the active `recipes`, `meal_plans`, and `meal_plan_meals` tables have been saved as JPEG files in `public/assets/nutrition/photos/`. The same images are served by GitHub Pages for all users, avoiding cross-network access to Unsplash on client devices.
- The unreachable URL `photo-1571212515416-fca77afa66ee` returned 404; its local file is a matching cottage-cheese photograph (the successful `photo-1490645935967-10de6ba17061` source).
- `nutritionImageSrc` resolves known Unsplash references to GitHub Pages assets; unknown image sources preserve their original URL and failed image loads show a neutral image placeholder instead of a broken icon.
- `scripts/mirror-nutrition-images.mjs` records and verifies the upstream sources; workflow exists for reproducible downloads. It does **not** re-download during routine app builds.

## Training / nutrition detail polish — November 2026
- Recipe and meal-plan detail pages hide the bottom app navigation, but only while nested details are displayed. Increase detail-page bottom padding to 76px and content bottom padding to 64px, allowing users to scroll the last card farther up.
- On a meal-plan detail page, horizontal touch gestures on the image switch meals: left = next, right = previous, minimum 55px horizontally and predominantly horizontal. The 48px left edge is reserved for native swipe-back, and indices clamp to existing meal range. Dots and previous/next controls remain.
- Training tab icons are selected via `data-training-tab` IDs instead of nth-child positions: recommendations sparkles, catalog grid, mine bookmark, received arrow into a tray, completed checkmark, create plus-square.
- Training section headers do not repeat tab names or the generic label “Программы”. Catalog counters are suppressed; on My Programs the create-program button appears before filtering/sorting controls.
- The received-program form follows shared typography/spacing tokens, with a short instruction instead of another heading.
- If a valid locally saved new-program draft exists, tapping Create displays an accessible choice popup **before** the editor. Continue restores the draft untouched, Start over explicitly deletes the draft before opening an empty editor, and Cancel leaves the user on Training. Invalid drafts offer only a safe start-over option.

## Training program detail unification & update notice
- Training list cards use **square 104×104 photo boxes**, exactly like Recipes and Ready Meal Plans; images are absolutely positioned with object-fit:cover so arbitrary aspect ratios cannot stretch or shift the card.
- Both catalog and personal program detail pages reuse `ProgramOverviewIntro`, `ProgramOverviewStats`, and `ProgramOverviewMeta`, with the same order: cover → name/description/categories → state/action → metrics → metadata → workouts. Personal pages retain their live scheduling, editing and sharing. Catalog programs show their cycle and a join action, but no share button.
- The Receive Program tab has no duplicate Create Program button. Training tab symbols are 40×40 CSS background images and share a single pixel size across all six tab tiles.
- The GitHub Pages workflow embeds `VITE_APP_BUILD_ID=github.sha` in the Vite bundle and writes `dist/version.json` with that SHA only after a successful build. The active app checks the deployed manifest every 90 seconds and on focus/visibility; when it differs, a small update icon (see below) offers an explicit hard-navigation to the new build, preserving URL/share parameters. Never prompt on local `dev` builds or when offline.

## New version icon — November 2026
- The bottom banner «Доступна новая версия GYM APP / Обновить» is replaced by a **36px round icon in the top-right corner** of the app column: two circular arrows chasing each other with a small **«!» at their bottom right**. Ink background, surface-coloured strokes, float shadow; it inverts with the dark theme.
- Tapping the icon itself performs the hard-navigation; the arrows spin while the new build loads. Screen readers hear «Доступна новая версия GYM APP» once, and the button is labelled «Доступна новая версия GYM APP. Обновить».
- Placement, below the safe area:
  - nested top bars (the `min-height:64px` list in `design-system.css`): centred in the bar's empty 44px right slot, mirroring the back button, with a 44px touch target;
  - program details: in the back-button row;
  - home and the account screen, whose right slot already holds the profile or settings button: 10px to the left of that button;
  - any other screen without a known top bar: 4px from the corner (fallback).
- Not shown:
  - root tabs without a top bar (Тренировки, Статистика, Питание, СпортПит), including their modal sheets. A detail opened inside a tab (program, recipe, meal plan, sports nutrition item) has its own top bar and shows the icon;
  - workout result screen, because «Готово» occupies that corner; the icon reappears on the next screen.
- On screens wider than 430px the icon stays at the edge of the centred app column, not the window.

## Program description and workouts sections
- Both catalogue and user-created program pages share a two-option top switcher: **Описание** / **Тренировки**, reusing `ProgramDetailTabs`.
- The Description section shows program cover/name/categories, statistics and characteristics, plus sharing/participation status for personal programs. The Workouts section shows the training cycle with exercises, or the personal program's schedule and workout structure.
- The catalog-only introductory status box “Программа из каталога” / “Присоединитесь, когда будете готовы” is removed. The **Присоединиться к программе** action stays in the fixed bottom footer.

## Program detail header and deletion — November 2026
- The shared Description/Workouts tabs sit **inside** the top detail bar, replacing the title “Моя программа” or “Программа”; there is no extra row.
- After the photo show name, optional description, then larger category and creation-fact chips (place, equipment, level), then metrics.
- Remove the large “Активна” status card while keeping pause/resume/complete and start-date editing as unframed management controls.
- At the bottom of a user-created program’s Description content, show **Удалить программу** followed by **Поделиться программой**. Never show these actions for catalog-adopted programs.
- Deleting requires confirmation and archives a user-owned program, preserving historic sessions and honoring existing foreign keys. An active or paused program must be completed first. Refresh the list after successful archival.

## Restore compact program fact cards and hide main navigation
- The program-detail stats (“Этапы”, “Тренировок”, “Упражнений”, “Циклов”, etc.) again use their original compact 3-column card geometry from `src/program-detail.css` (67px minimum height).
- “Место”, “Оборудование” and “Уровень” again appear in the original single metadata card with horizontal rows (52px minimum height), including “Нет данных” fallback where applicable.
- Do not show the common 5-item bottom app navigation on either personal or catalog program detail (`body:has(.program-detail-phone) .app-bottom-nav`). The dedicated program action footer remains accessible.

## Program detail typography and custom exercise photos — November 2026
- The Description/Workouts detail header switcher has only labels, no border or filled pill. The active label is black with a 2px underline, inactive labels muted.
- Program details reuse standard typography: 12/16 for metadata labels, 14/20 for values and body, 20/24 for heading/metric values, 16px main section rhythm. Place/Equipment/Level remain rows inside the original unified metadata card rather than independent tiles.
- Users can add a photo to a newly created private exercise or upload, replace, remove an image while editing it. JPEG, PNG, WebP up to 8 MB. Photo preview and thumbnail appear within the exercise library and detail sheet.
- The database stores a `photo_path` string in `public.exercises`; images are stored in the **private** Supabase `exercise-photos` bucket, with RLS permissions restricted to an authenticated user's folder. The existing v2 catalog view is not modified; owner-specific photo paths are loaded separately from `public.exercises`.
- New photo uploads are kept only after successful exercise row update. Replacing/removing a photo cleans up the old object; an error leaves the existing photo intact. Existing exercise video behavior is preserved.

## Multi-photo galleries for custom exercises
- Up to **10 photos per exercise** (JPEG, PNG, WebP; max 8 MB each), selected together or appended later. Editing supports individual removal, with changes committed only when the form is saved.
- `photo_paths text[]` contains ordered file paths. Earlier `photo_path` entries are backfilled as the first photo; `photo_path` continues to store the first/cover image for compatibility.
- Custom exercise cards show swipeable photos with arrows and pagination. Tap an image to open a full-screen viewer with swipes, arrows, keyboard navigation and Escape to close.
- Files remain private in `exercise-photos` Storage; old objects are deleted only after successful database update. Other users cannot fetch the photos.

## 2026-11-04 — Showcase catalog only, preserving personal programs
- The shared catalog (`public.catalog_programs`) temporarily contains **one published demonstration program**: **«Полное тело · 3 тренировки в неделю»** (`source_key=gym-complete-fullbody-3day-demo-v1`).
- The original 42 imported catalog programs are **unpublished**, not physically deleted. This is deliberately reversible: their content and any existing references from user-owned program copies remain intact. Do not modify `public.programs`, enrollment, schedules or workout history for this cleanup.
- New showcase: full description, four tags, training location, equipment, level, three complete workouts (18 exercise slots, 16 unique canonical exercise names), numeric approach/repetition prescriptions, an 8-week recommended schedule, progression and warm-up advice.
- The source payload additionally includes `cover_image=fitness-club-banner.webp`, and `details` with duration, goal, frequency, schedule, rest, progression and cooldown. Both the catalog list cover and the shared detail hero reuse the existing image hosted under `assets/fitness-club-banner.webp` and resolve it through Vite `BASE_URL`.
- `CatalogProgramFacts` renders optional extended attributes within the **Описание** tab, without introducing a new card section or affecting user-owned detail pages.
- The public catalog UI must continue to filter `published=true` in both list and individual lookup, never surface unpublished rows through search.

## Program tags and selectable characteristics — 2026-11-04
- Mini-tags are directly below the program title and above the description. `CATEGORY_OPTIONS` is the only source for newly selected category tags.
- `PLACE_OPTIONS`: Тренажёрный зал, Дом, Улица, Неважно. `EQUIPMENT_OPTIONS`: Полный зал, Свободные веса, Тренажёры, Минимум оборудования, Без оборудования. `LEVEL_OPTIONS`: Начальный, Средний, Продвинутый.
- Dropdowns for other optional characteristics: Goal, Duration, Frequency, Training time, Schedule, Recovery, Progression, Warm-up and After training. Choices persist in the private user's `public.programs.details` JSONB field.
- Numeric cards for stages, workouts and exercises derive from the structure and are not manually selected.
- Workout views no longer display the word Структура; counts use body typography. Expanded workout exercises show only sets/reps/rest and never freeform technique notes.

- Catalog adoption now copies any selected attributes from `catalog_programs.source_payload.details` into the newly created user's `programs.details` in the same transaction, using an invoker trigger. This keeps the catalog and joined personal-program detail cards consistent.
- Existing published demonstration catalog program is normalized to four selectable category tags: `Всё тело`, `Силовые`, `Набор мышечной массы`, `3 раза в неделю`, with `Полный зал` equipment and selected options for all nine extra fields.

## 2026-11-05 — Program schedule, completed workout editing and push lifecycle
- Personal-program detail has two common tabs (Описание, Тренировки); the third, График, is visible only when the program's current participation is active. Tabs are positioned below the back arrow. A 100dvh flex shell scrolls only its content, with space for fixed primary actions.
- Descriptions now appear as a 5-line white card after the compact Место/Оборудование/Уровень metadata; show Подробнее/Скрыть for overflow. The catalog detail omits the Cycle/In cycle/Repeats stats trio.
- Root headings on Training, Statistics, Nutrition and SportPit are suppressed. Training uses a compact horizontal tab nav, 42px search, icon-only filter/sort and outlined Создать button on three tabs. Personal programs are separated into currently active/paused runs and personally authored templates; completed tab loads ten most recently completed runs.
- Finished workouts open their saved results and support correction of the completion date (today or earlier) and each legacy weight/repetition. `completed_on` overrides the display/statistics date while preserving `ended_at` for audit. Scheduled workouts can be manually marked completed: previous matching exercise+set weights and repetitions are copied only if they exist; otherwise weights remain blank, and the result stays editable. All writes use owner-checked RPC and existing per-set RLS.
- A private Supabase pg_cron job checks workouts every minute. After 30 minutes without persisted set activity, it queues a reminder; after 3 hours from start it auto-completes the workout and preserves logged sets. The Edge sender reads queued reminders and sends Web Push to subscribed devices, respecting user settings. Cron passes a Vault-backed token through pg_net; the Edge function validates it via an access-restricted RPC. Private VAPID key exists only in Supabase Vault; the public VAPID key is a build-time browser setting.
- Browser notifications require user permission and an active browser subscription; install the PWA to enable supported mobile push (iOS requires Home Screen installation). The user can enable push under Настройки → Уведомления. Delivery for a particular device must be verified on that device.

## Exercise card in an active workout — November 2026
- One stylesheet, `src/workout-exercise-card.css`, owns the card; the old card rules were removed from `workout-session.css`, `workout-session-active-v2.css`, `-v3.css` and `-figma.css`.
- Order: eyebrow «N · muscle group» → exercise name with an **info icon** (tapping the name opens the exercise information, so the icon belongs there) → prescription, if any → column head → set rows → one row of three equal buttons **«+ Подход» · «+ Разминка» · «История»** → «Заметка» and the note field.
- «История» opens the history sheet: the best set and one table of past workouts (#160, below). Its icon is a clock turning back, never the info icon.
- Type scale, nothing else: eyebrow and column head 10/13 (700/600, uppercase), buttons 12/16 600, set number 14/20 700, name 16/21 700. Inputs and the note stay at 16px so iOS does not zoom on focus.
- Controls are 32px high: weight and reps fields (10px radius), the ✓ and delete buttons, the three action buttons and the «⋯» menu. A set row is 40px. The buttons are plain filled tiles (`--surface-2`), without dashed outlines.
- The unit is named once, in the column head («кг» or «lbs»); an empty weight shows «—», an empty reps field shows the planned reps.
- The note has the short caption «Заметка» (10/13, like the column head) and no hint: one 36px line with «…» as the placeholder. It grows to two lines while focused or filled, and up to 140px with its content where `field-sizing` is supported.
- Colours come only from theme tokens, so the card follows the dark theme. A completed set is tinted `color-mix(in srgb, #2e9e57 13%, var(--surface))`; its ✓ button is filled with `--ink`.

## Set order in the exercise card — November 2026 (#60)
- The card has one kind of set row for every exercise since December 2026 (#206): two fields named by the column head.
- Both kinds share one order, built in `src/lib/setOrder.js`: warm-up sets first, then working sets, each group in its stored order. Labels follow the shown order: «Р1, Р2…» for warm-ups (muted number), «1, 2…» for working sets. CSS no longer reorders rows.
- «+ Разминка» adds the warm-up under the last warm-up, above the working sets, on either kind of row. The order is also stored on the server, so the history and the next load agree with the screen.
- The set number is the drag handle: hold it for 250 ms, then drag the row up or down. A swipe that starts on the number moves nothing (the number has `touch-action: none`, the rest of the row scrolls as before). The lifted row gets a shadow and `--surface`, numbers update while dragging. A warm-up cannot go below a working set, and a working set cannot go above a warm-up.
- Releasing saves the whole order with one call (`reorder_performed_sets`), so it is never half-saved. If the save fails, the rows return to where they were and the footer shows «Не удалось сохранить порядок подходов.». A set that is still being created cannot be dragged.
- Styles: `src/workout-set-order.css`. Checks: `tests/workout-set-order.mjs` (`test:ui-audit`), `tests/set-order-db.mjs` (`test:lifecycle`).

## Machine and execution settings of an exercise — November 2026 (#149)
- Two separate things, never mixed. **«Тренажёр»** is the one entity the user creates, with its own **characteristics**: «Положение сиденья», «Положение спинки», «Положение упора для ног», and for cables «Рукоять» and «Положение рукояти». **«Настройки выполнения»** is how the exercise itself is done, whether or not there is a machine: the grip (width and kind), the stance (width, toes in or out, toes up or down, height on a platform, heels) and the bench angle. Which of them an exercise has is in `src/lib/executionSettingFields.js`: by the catalog key for exercises on machines, by the muscle group for the rest. There are no separately saved settings and no word «набор» anywhere. A machine is known by its name only: no manufacturer or model.
- **Values are chosen from lists**, so the same grip is always written the same way and results can be compared. The lists are in `src/lib/exerciseConfiguration.js` and are worded as the exercise catalog words its variations: «параллельный» хват (not «нейтральный»), носки «параллельно» and «наружу» (not «прямо», «врозь»), three heights on a platform. Every list ends with «Другое…», which opens a line for a value of the user's own. Only a seat, a back and a foot support are typed, as numbered on the machine.
- **How a value reads** in the card and in the history: a grip is one phrase ending in «хват» («Широкий обратный хват», «Узкий разнохват»); a handle is «Рукоять канат, сверху»; «Узкая постановка ног», «Носки наружу, на себя» (the word «Носки» once for both things said about them), «Ноги высоко на платформе», «Пятки на возвышении», «Скамья 45°»; a machine's own settings are short, «Сиденье 4 · Спинка 2 · Упор 3». A value of the user's own stands under the name of its field («Вид хвата: молот»).
- **In the card it is a memo**, read once before the first set, under the exercise name: no captions, no fills, everything at the left edge, one size of type (12/16). The machine's name in `--ink`, under it the machine's own settings in `--muted`, then how the exercise is done in `--ink`; a `--line` hairline parts the memo from the sets. A long line wraps instead of being cut: it is there to be read. An empty place says in `--muted` what goes there: «Тренажёр не выбран», «Хват», «Постановка ног», «Угол скамьи». Each of the two lines has an arrow at its right edge and opens its sheet; nothing unfolds inside the card. Only an exercise the catalog ties to machine types has the machine's line; an exercise with no settings of its own has no second line. Since #173 the second line does not depend on the kind of set rows: see «Как выполняю» in every exercise card. The owner chose this from five layouts, by how the card is used: the machine and the stance are read once, then the sets are entered several times in a row.
- **A line opens a bottom sheet**, the shared `.workout-modal-card` of this screen, like «История» and «Прошлые заметки». Its head names the exercise (12/16, sentence case) over the title (20/24): «Тренажёр» over the list, «Новый тренажёр» or «Изменить тренажёр» over the form, «Настройки выполнения» over the exercise's fields.
- «Тренажёр» lists the user's machines as rows: a round mark, the name (14/20 600) and under it the machine's filled characteristics as two small columns, caption and value, one characteristic per line (10/13 400, never bold, never in one run-on line); then «Без тренажёра». **A tap on a row chooses the machine and closes the sheet.** A pencil at the right of a row opens that machine's form. Under the list is a full-width «+ Добавить тренажёр».
- One form, in the same sheet, creates and changes a machine: «Название в моём зале», then «Способ нагрузки», each on its own row and never cut (both required; the only way of loading is chosen in advance, and a created machine keeps it), then «Характеристики» with the machine's fields for this exercise, two in a row, all optional. A machine with nothing of its own to set (a Smith machine) has no «Характеристики». «Отмена» and «Сохранить» stand side by side; «Сохранить» is the filled button; «Отмена» returns to the list.
- The form of an existing machine ends with **«Удалить тренажёр»**: a full-width line of text in `--workout-danger` without a fill, under the two buttons. It asks first (`window.confirm`, as the other removals on this screen), then the machine leaves every list. The machine is archived, not deleted: sets recorded on it stay in the history.
- A refusal stands under its own field in `--workout-danger`, and the field gets a danger border. A save or a removal returns to the list, where a green plate says «Тренажёр сохранён и выбран», «Тренажёр сохранён» or «Тренажёр удалён». Nothing about this goes to the footer of the screen.
- «Настройки выполнения» is the same sheet with the exercise's fields, two in a row, and a filled «Готово». What is chosen is kept however the sheet is closed. Nothing is saved by name; the values of the last workout are filled in (since #290: of the last workout of the same program, and never in a one-off workout). Changing the machine does not touch these settings.
- A machine belongs to the exercise it was created in and is listed only there (#183, see the next section); its characteristics are stored with it for that exercise. New sets are recorded with the chosen machine, its current characteristics and the exercise's settings; recorded sets keep theirs. The next workout opens the exercise on the machine and with the settings of its last one (since #290 the settings only in a workout of a program, see «What a new workout remembers»).
- Type scale: a machine's characteristics in the list 10/13 400, the memo, captions and messages 12/16, names, buttons and field values 14/20, the sheet title 20/24 700. Field values are 14px at the owner's request, so the sheet overrides the 16px guard for phones in `design-system.css` with `!important`; the viewport's `maximum-scale=1` is what keeps iOS from zooming in on them, so it must stay. If an iPhone still zooms in on a tap, keep 16px and shrink the field with `transform: scale()` instead. No field has a hint inside it.
- Sizes in the sheet: fields 36px with a 10px radius on `--surface`, buttons 40px with `--radius-sm`, a row of the list at least 52px. Rows are 12px apart, paired fields and buttons 8px, a caption and its field 4px. A caption too long for half a narrow sheet wraps; its field stays in line with its neighbour.
- Styles: `src/workout-execution-settings.css`. Checks: `tests/workout-machine-block.mjs` (`test:ui-audit`), `tests/exercise-configuration.mjs` and `tests/exercise-catalog-v2-db.mjs` (`test:catalog-db`). The four new columns come with `supabase/migrations/20261129160000_machine_characteristics.sql`.

## A machine belongs to its exercise — December 2026 (#183)
- Before, «Тренажёр» listed every machine of the user that is loaded the same way as the exercise, so a machine created in «Разгибание ног» also stood in «Отведение ног». The owner's rule: a machine is tied to the exercise it was created in and never appears in another one.
- The list of an exercise holds only the machines created in that exercise. «+ Добавить тренажёр» creates the machine for this exercise; two exercises may each have a machine of the same name, and they are two machines. Nothing in the sheet or the form looks different.
- A machine keeps its exercise for good, like its way of loading: the name and the characteristics can be changed, the exercise cannot. To have the machine in another exercise, create it there.
- Machines made before the change went to the exercise their characteristics were written for; a machine without characteristics went to the exercise of the first set recorded on it (in one workout, the exercise that stands higher). Characteristics come first because the form is filled on purpose, while a set could be recorded on a machine picked by a stray tap in the old shared list: the owner chose this for her «Hammer Меркурий», whose first set was in another exercise. A machine that was never used has no exercise and is listed nowhere.
- An exercise whose last workout was done on a machine of another exercise opens with «Тренажёр не выбран». Its recorded sets keep that machine in the history and can still be corrected.
- The database holds the rule too (`supabase/migrations/20261214120000_machine_per_exercise.sql`): `equipment_instances.exercise_id`, required for a new machine and never rewritten, and characteristics are accepted only for the machine's own exercise. A copy of the app that has not been updated yet cannot create a machine until it is updated.
- Checks: `tests/machine-per-exercise-db.mjs` (`test:catalog-db`) and `tests/workout-machine-block.mjs` (`test:ui-audit`). Stand: `&contract=1&machines=2&abduction=1&previous=1` (`tests/ui/README.md`).

## «Тренажёр» for the rebuilt base — December 2026 (#233)
- The line vanished from the cards: the base rebuilt from the sheets has neither measurement contracts nor links to machines, and the line asked for both. Now only the catalog's link decides. The look of the line, the list and the form is that of #149.
- 159 exercises have it: machines, hack and Smith machines, cables, the gravitron, Hammer, the T-bar and back extension benches. Free weights, the bar, dips and the landmine do not. The list, with the ways of loading and the characteristics of each, is `src/lib/rebuiltExerciseMachines.js`; the database holds the same links (`supabase/migrations/20261216120000_rebuilt_exercise_machines.sql`). A new machine exercise of the sheets must be added to both.
- What the card already offers as a variation («Рукоять», «Положение блока», «Положение спинки») is not asked again in the machine's form.
- Weight × reps rows cannot carry a machine, so the choice is kept on the workout's exercise row beside the settings (`configuration.equipment_instance_id`, null for «Без тренажёра»). It survives a reload, and the next workout opens the exercise on the same machine. The history does not name the machine.
- A replaced exercise no longer keeps the machine and the settings of the exercise that left.
- Checks: `tests/rebuilt-exercise-machines-db.mjs` (`test:catalog-db`), `tests/workout-settings-any-exercise.mjs` and `tests/workout-machine-block.mjs` (`test:ui-audit`). Stand: `&machines=1&base=1` (`tests/ui/README.md`).

## Adding an exercise to an active workout — November 2026 (#61)
- Every active workout, from a program or standalone, ends with a full-width **«Добавить упражнение»** button with a plus icon under the last exercise card: 48px high, `--radius-md`, `--surface` with a `--line` border, 14/20 600 in `--ink`, the icon 18px. It keeps the same `--card-gap` as between the cards and scrolls with them; the fixed footer never covers it.
- A workout without exercises shows the hint «Пока нет упражнений. Добавьте первое, затем укажите подходы и результаты.» above the button; a standalone workout adds «Ничего из программы не копируется.». The button used to sit above the list and existed only in standalone workouts.
- The button opens the exercise picker as a bottom sheet («Текущая тренировка» / «Добавить упражнение»), the same sheet as «Заменить упражнение». The exercise goes to the end of the workout with one empty working set.
- In a workout from a program, picking an exercise first asks **«Куда добавить упражнение?»** over the picker, in the scope sheet that «Переместить упражнение» already uses: the exercise name as the title, the note «Во всю программу — упражнение появится и в следующих таких же тренировках. Завершённые тренировки не изменятся.», then **«Только в эту тренировку»** (primary), «Во всю программу» and «Отмена», which goes back to the picker. The tapped answer reads «Добавляем…» while it is saved. A standalone workout has no program, so it adds at once.
- «Во всю программу» also appends the exercise, with one set without planned reps, to the program workout this one was made from and to every such workout that has not started yet. Finished, skipped and started workouts keep their plan.
- A failure goes back to the picker («Не удалось добавить упражнение.») so the user can try again; closing the picker dismisses it.
- After adding, the sheet closes and the new card is scrolled fully between the top bar and the footer. A card whose last set was deleted hides the «кг / Повт.» column head.
- An exercise added only to this workout has no program exercise behind it, so while the workout holds one, «Переместить упражнение» offers only «Только в этой тренировке». One added to the program can be moved in all such workouts too.
- Styles: `src/workout-exercise-adder.css`; the question raises `.reorder-scope-shell` above the picker (z-index 100 over 90). Checks: `tests/workout-add-exercise.mjs` (`test:ui-audit`), `tests/session-exercise-add-db.mjs` (`test:lifecycle`).

## Dark theme of the active workout — November 2026
- Outside the exercise cards, the active workout takes its colours only from the tokens that the dark theme redefines: `--bg`, `--surface`, `--surface-2`, `--ink`, `--muted`, `--line`. `--accent`, `--accent-soft` and `--muted-2` keep their light values on the dark theme, so these blocks do not use them.
- Accent blocks are filled with `--ink` and written in `--surface`: the «Тренировка идёт» header, «Завершить тренировку», the running rest timer, «Лучший подход» in the history sheet, the active unit and rest choice, and the primary buttons of the popups. On the dark theme they invert into light plates with dark text. Translucent details on them (caption, timer chip, progress track, timer buttons) are `color-mix(in srgb, var(--surface) N%, transparent)`.
- The «⋯» menu and the order confirmation use `--surface`; the exercise order and exercise information sheets and the bottom sheets use `--bg`; neutral buttons use `--surface-2`; separators use `--line`. Secondary greys that were lighter than `--muted` are `color-mix(in srgb, var(--muted) N%, var(--surface))`, so the light theme keeps its shades.
- «Поставить на паузу» and «Удалить упражнение» share `--workout-danger: color-mix(in srgb, #bc3f3f 75%, var(--ink))`: dark red on the light theme, soft red on the dark one.
- Scrims, shadows and the video frame of the exercise information stay dark on both themes. Error boxes keep their light pink background with dark red text, which is readable on both.
- `tests/workout-dark-theme.mjs` (part of `test:ui-audit`) fails when one of these rules gets a literal colour or a token that the dark theme does not redefine.

## Rest timer: the last 15 seconds — November 2026 (#63)
- While a rest runs, the progress bar under the countdown is `--surface` on the `--ink` plate. From the moment the display shows «0:15» down to «0:01» the bar turns red: a quiet hint that it is time to go back to the machine. At «0:00» the timer switches to its finished look («Отдых закончен», bar empty), as before.
- Only the bar changes. The plate, the digits, the caption and the buttons keep their colours, and nothing blinks or vibrates; the vibration stays at the end of the rest. «+30 сек» that brings the rest above 15 seconds turns the bar back to `--surface`.
- The red is `--workout-rest-ending: color-mix(in srgb, #ff453a 85%, var(--surface))`. The `--ink` plate inverts with the theme, so this red is mixed into `--surface`, not into `--ink` like `--workout-danger`: a bright red on the black plate of the light theme, a deeper red on the light plate of the dark theme. The colour changes over .3 s.
- The threshold lives in `src/lib/workoutTimers.js` (`REST_ENDING_SECONDS`, `isRestEnding`); the countdown gets the class `ending`. Checks: `tests/workout-timers.mjs` (`test:workout-ui`) and `tests/workout-dark-theme.mjs` (`test:ui-audit`).

## Rest timer: «−30 сек» and the stop cross — November 2026 (#105)
- The running countdown has three buttons in one row: **«−30 сек» · «+30 сек»** on the left and a **red ✕** at the right end. The two time buttons are compact: as wide as their text with 12px side padding, at least 72px, and they do not stretch. The cross keeps 44×36px.
- The cross stops the rest (screen readers: «Остановить отдых»; on «Отдых закончен», «Закрыть таймер»). It replaced the text buttons «Остановить» / «Закрыть». The icon is 16px, a 2.2 stroke with round ends, on the same translucent plate as the other two buttons. Its colour is `--workout-rest-ending`, the red of the last 15 seconds (#63): it is mixed for the `--ink` plate, so it stays readable on both themes.
- «Выключить» is no longer on the running countdown: next to stopping it read as the same action. Turning the timer off stays on the idle row (the «Авто» mark since #106), which the cross leads to.
- «−30 сек» takes 30 seconds off the rest. The bar is recounted for the shortened rest, so «+30 сек» right after it returns the countdown and the bar to where they were.
- It never ends the rest: with «0:30» or less on the display, and on «Отдых закончен», the button is disabled (the footer's usual 45% opacity) and stays in its place, so the other buttons do not move under the finger. Ending the rest early is the cross.
- The row stays one line down to 320px; a second row would make the footer cover the end of the list.
- The same countdown is in the footer of the exercise information screen, so it looks the same there.
- Logic: `shortenRestTimer` and `canShortenRest` in `src/lib/workoutTimers.js`; the step is `REST_STEP_SECONDS` in `src/components/workout-session/RestTimerDock.jsx`. Check: `tests/workout-timers.mjs` (`test:workout-ui`).

## Rest timer: the idle row — November 2026 (#106)
- While no rest is running, the footer row reads: a 20px stopwatch, **«Таймер»** (14/20 700) with its mode under it (12/16 500, `--muted`), the **«Авто»** mark and the start button **▶ 01:30**. Before #106 it was the caption «Таймер отдыха выключен» / «Таймер отдыха · 01:30» lying on the background and two look-alike outlined buttons, «Запустить» and «Включить» / «Выключить», which were easy to confuse.
- The mode line says what will happen: **«Ручной запуск»** while «Авто» is off and **«Запуск после подхода»** while it is on.
- «Авто» turns starting the rest after every completed set on and off. Off: a 1px `--line` outline, `--muted` text, no fill. On: an `--ink` frame, `--surface` fill, `--ink` text and a 13px tick before the word. Screen readers get «Автозапуск таймера после подхода» with `aria-pressed`. Turning it off also stops a running rest, as before.
- The start button starts the rest now. It shows the rest time of the exercise the user has reached instead of a word, so the time is in the row once: `--surface-2` fill, `--ink` text, 14px 800 with tabular digits and a 12px play triangle. Screen readers get «Запустить таймер отдыха, 01:30».
- Both buttons are 36px high with a 12px corner. The two text lines are 20 + 16px, so the row keeps the 36px it had and the footer does not cover more of the list.
- The start button stands at the right end and does not move when «Авто» changes its width.
- Narrow phones: the buttons keep their size and the mode line gives way. Below 375px the stopwatch is hidden so that «Запуск после подхода» fits at 360px; at 320px the line ends with an ellipsis.
- The running countdown (#63, #105) is unchanged and takes the place of the row. The same row is in the footer of the exercise information screen.
- Markup: `RestTimerDock` in `src/components/workout-session/RestTimerDock.jsx`; styles: `src/workout-session-active-v3.css`. Checks: `tests/workout-timers.mjs` (`test:workout-ui`) and `tests/workout-dark-theme.mjs` (`test:ui-audit`).

## Saving a set over a lost connection — November 2026 (#64)
- The second kind of set row this section described, with ✓ as the only way to save, «Отменить» and an error under the row, is gone since December 2026 (#206, «One format of a set»). What a failed save looks like now: «A set that failed to save is marked in its row» (#179).
- On the active workout stand, `&save=fail` makes every set save fail as on a dead connection. Check of the writer: `tests/set-saving.mjs` (`test:catalog-db`).

## Exercise information during a workout — November 2026 (#65)
- Tapping an exercise name in an active workout opens «Упражнение» (video, muscle groups, technique, description). It used to be a fixed layer over the workout with a scroll of its own, nested in `.phone`, which already scrolls the long exercise list; on the phone it scrolled poorly, and it covered the footer with the rest timer.
- It is now a screen of the workout: while it is open the workout header and the exercise list are hidden (`display: none` through `.phone.workout-session-phone:has(> .exercise-info-screen)`), and the information scrolls in `.phone`, the only scroll container, like the list. Its own header «Упражнение» with «Назад» stays on top (sticky); the back swipe from the left edge closes it as before.
- It opens at its top. «Назад» returns the list to where it was scrolled.
- The footer stays under it with the rest timer only: the idle row «Таймер» with «Авто» and the start button ▶ 01:30 (#106), or the running countdown with «−30 сек · +30 сек» and the stop cross (#105). «Поставить на паузу» and «Завершить тренировку» are on the workout screen, not here. «Запустить» on this screen starts the rest of the exercise on screen, with its rest time and its name in the countdown.
- The end of the description clears a running countdown: `main` keeps `calc(56px + env(safe-area-inset-bottom))` below it, in addition to the 96px of `.phone`.
- Tapping «Назад» while the description is still loading no longer reopens the screen when it arrives.
- A failed load (#104) leaves the name, muscle group and equipment from the workout on screen and shows «Не удалось загрузить информацию об упражнении.» in the footer, above the rest timer. Opening the information again clears that message before the new load starts, so it never stays next to information that has loaded; before #104 it stayed until a set was saved. Only the latest request may show a failure or end «Загружаем информацию…»: a slow failure of an earlier one does not land on the exercise opened after it. On the active workout stand `&info=fail` makes the first load fail and the next ones succeed.
- Styles: `src/workout-exercise-info-screen.css`; the exercise order (`.exercise-reorder-screen`) stays a fixed layer with its own scroll in `src/workout-session-active-v2.css`. Check: `tests/workout-exercise-info-screen.mjs` (`test:ui-audit`).

## Starting or marking a workout done — November 2026 (#66)
- A workout that has not started ends with **«К тренировке»** instead of «Начать тренировку». It opens a bottom sheet (the shared `.workout-modal-card`) with the date as the caption, the workout name as the title (20/24 700) and two buttons: **«Начать»** (`--ink`) and **«Отметить выполненной»** (`--surface-2`). Since #277 they are ordinary buttons of the app, 38px (`--control-button`) with a 12px corner and a 14/20 600 word in the middle, with no caption under it.
- «Начать» starts the workout as the old button did and reads «Начинаем…» meanwhile. A refused start closes the sheet and shows its error under the plan, with «Перейти к текущей тренировке» when another workout is active.
- «Отметить выполненной» turns the sheet into «Отметить выполненной?»: the same note as on the home screen (weights and reps come from the previous workout, results stay editable), «Дата выполнения» (the planned date if it has passed, otherwise today; never later than today), then «Отметить выполненной» and «Назад». Saving uses `mark_scheduled_workout_completed`, the RPC behind the home screen and the program schedule, and opens the saved result, as the program schedule does.
- Server refusals read in Russian in all three places (another active workout, already completed, skipped, a future workout, a date after today, an inactive program); before #66 they showed the server's English text. A save whose answer was lost is recognised by reading the workout back.
- The sheet's caption is 12/16 sentence case: the 8px uppercase caption of the other workout sheets is not in the type scale. The date field is 16px so iOS does not zoom in. Colours come only from the dark theme tokens.
- Both not-started screens use the sheet: the first one (`src/components/workout-session/PlannedWorkout.jsx`) and the one after «Перенести на сегодня» (`src/components/workout-session/PlannedWorkoutAfterMove.jsx`). Component: `src/components/WorkoutStartChoice.jsx`; styles: `src/workout-start-choice.css`. Check: `tests/workout-start-choice.mjs` (`test:ui-audit`). On the active workout stand, `&planned=1` opens the workout before its start and `&mark=fail` makes marking it done fail.

## Home daily summary — November 2026 (#74)
- The workout title in the «Тренировка» card keeps its words whole. Before #74 it wrapped anywhere, so «Домашняя оздоровительная» read «Домашняя / оздоровительна / я». Now, when one word is wider than the card, the whole title gets smaller, 1px at a time, from 20px (`--text-h2`) down to 14px (`--text-body`), with a line height of 1.2 of the size. On a 393pt iPhone «Домашняя оздоровительная» is 16px, on 375px 15px; titles that fit, such as «Ноги и ягодицы», stay at 20/24. On phones narrower than 370px the two cards stack and the title has room at 20px.
- A word that does not fit even at 14px is hyphenated (`hyphens: auto`, `lang="ru"`), or broken where the browser has no dictionary.
- `WorkoutTitle` in `src/components/HomeScreen.jsx` measures the title before paint, again when the web font arrives and when the card changes width, and sets `--workout-title-size`.
- «Питание» shows «Белки», «Жиры» and «Углеводы» as the rows of one list: label 10/13 in `--muted` on the left, value 12/16 600 on the right. A three-column grid left 27px per macro, and the labels slid under the values.
- Carbs are back on the home card (#94); since September they had been hidden with `.summary-col.food .food-stat:last-child{display:none}`. The rows have no plates: 6px above and below, no side padding, a 1px hairline `color-mix(in srgb, var(--ink) 10%, transparent)` between rows. With the plates' 8px side padding «Углеводы» (47px) and «420 г» (31px) needed 102px, while the card's content is 93px wide on a 375px phone and 101px on 393px; without it a row fits from 371px, the narrowest two-column width, even with «1000 г». The hairline comes from `--ink`, so it shows on `--accent-soft` and on the dark `--surface` without a dark-theme rule. The card is 196px high on a 375px phone, 14px more than with two plated rows.
- Styles: `src/home-summary.css`, imported in `src/main.jsx` after `design-system.css` and `ui-layout-audit.css`. Check: `tests/home-summary-fit.mjs` (`test:ui-audit`).

## Theme «Как в системе» — November 2026
- `<html data-theme>` is only ever `light` or `dark`. «Как в системе» (`system`) is resolved to the phone's current mode and follows it while the app is open, so every `html[data-theme='dark']` rule serves it too. Write dark rules for `html[data-theme='dark']` only; there is no `data-theme='system'` rule to keep in step.
- Before, `system` reached `<html>` as is. Only the colour tokens followed the phone (a `prefers-color-scheme` block in `src/settings-screen.css`), while the component rules for the dark theme did not apply: on a phone in dark mode the home «Питание» card stayed `--accent-soft` under light text, and «2105» could not be read.
- The settings and `localStorage` keep the chosen value, `system`; only `<html>` gets the resolved one. Explicit «Светлая» and «Тёмная» ignore the phone.
- Code: `applyTheme` in `src/lib/appearance.js`, called from `App.jsx` (cached settings at start) and `SettingsScreen.jsx` (choice). Check: `tests/system-theme.mjs` (`test:ui-audit`): it switches a fake phone between modes and fails if anything else sets `data-theme` or a stylesheet targets `data-theme='system'`.

## Home calendar on the dark theme — November 2026
- The home calendar was drawn with light-theme literals, so on the dark theme the month arrows were light plates without a visible arrow, the days of the shown month were dimmer than the days of other months, and the workout dots, the today ring and the selected circle were black on the black card.
- On the dark theme the calendar takes its colours only from the tokens the dark theme redefines, as the active workout does:
  - month arrows: `--ink` on a `--surface-2` plate;
  - days of the shown month: `color-mix(in srgb, var(--ink) 84%, var(--surface))`, the contrast of `#3d3d3a` on white; days of other months: `--ink` at 30%, the contrast of `#b9b9b4`;
  - workout dots and the dot under the selected day: `--ink`; the today ring and its digits: `--ink`; the focus outline: `--ink`;
  - the selected day inverts like the other accent blocks: an `--ink` circle with `--surface` digits, without the shadow.
- The light theme is unchanged, pixel for pixel: every rule is scoped to `html[data-theme='dark'] .calendar-card`.
- Styles: `src/home-calendar-dark.css`, imported in `src/main.jsx` after the global layers. Check: `tests/home-calendar-dark.mjs` (`test:ui-audit`): it fails on a literal colour, on a token the dark theme does not redefine, or on a rule outside the dark theme.

## Statistics: per-workout averages without outliers — November 2026 (#77)
- A workout whose timer was never stopped is saved as completed with a duration of many hours. One such session made «Средние показатели → Одна тренировка» show 17 h 20 min for a month of four workouts.
- A workout is an outlier, by its duration only, when it is longer than 4 hours, or longer than 2 hours and more than 3 times the median of the period. The median rule needs at least 3 plausible workouts in the period and ignores the ones already rejected by the 4-hour limit.
- An outlier is left out of all three averages («Время», «Тоннаж», «Подходов»), in the block and in the favourite cards, because its sets belong to an unfinished workout. The averages divide by the workouts that are left.
- Totals («Время», «Тоннаж», «Подходов», «Тренировок»), the chart, the calendar and «Тренировки периода» still include every workout.
- When something is left out, the block counter reads «3 из 4 шт.» instead of «4 шт.».
- Code: `src/lib/statisticsAverages.js`, used by `StatisticsScreen.jsx`. Check: `tests/statistics-average-outliers.mjs` (`test:core`), which replays the month from the issue.

## Home advertising banner: full-width slide, swipe, no arrows — November 2026 (#92)
- This replaces the #78 layout, where the arrows stood in 36px gutters beside a narrower slide: the gutters showed as dark fields around the artwork.
- The carousel has **no arrows**. The slide changes by a horizontal swipe, by the dots and by itself every 6 seconds. A swipe to the left opens the next slide, to the right the previous one; the ends wrap around.
- A touch counts as a swipe when it travels at least 45px and is clearly horizontal (`|dx| ≥ 1.3 × |dy|`), the same rule as in the exercise photo gallery. The card has `touch-action: pan-y`, so a vertical drag that starts on the banner scrolls the page.
- The 6-second countdown restarts after every change and waits while a finger is on the banner, so a slide the user has just opened is not replaced at once.
- The slide fills the whole card: the card takes the 800 × 385 ratio of the artwork, so nothing is cropped and no card background shows. On a 375px phone the card is 339 × 163px.
- The dots stay 12px above the lower edge of the card.
- Code: `PromoBanner` in `src/components/HomeScreen.jsx`, the swipe rule in `src/lib/carouselSwipe.js`, styles in `src/home-banner-swipe.css` (imported in `src/main.jsx` after the global layers). Check: `tests/home-banner-swipe.mjs` (`test:ui-audit`): it fails if arrows or gutters come back, the slide stops filling the card, or the swipe rule changes.

## Active section highlight on the dark theme — November 2026 (#96)
- On the dark theme the active section was highlighted too brightly. The bottom navigation glow is built from `--accent-soft`, which the dark theme does not redefine, so it stayed a near-white spot on the dark dock. The active tile of the Training slider is filled with `--ink`, which the dark theme turns into a near-white plate, and the active Training icons are drawn white, so the icon vanished on it.
- On the dark theme both highlights are a dimmed `--ink` over `--surface`:
  - bottom navigation: the same inset radial glow, from `--ink` at 14% in the centre to transparent at the edge (10% / 4% / 1% at 46% / 76% / 90%); the icon and label stay `--ink`;
  - Training slider: the active tile is `color-mix(in srgb, var(--ink) 18%, var(--surface))` with a `color-mix(in srgb, var(--ink) 45%, var(--surface))` outline; the white icon reads on it;
  - Nutrition slider, the same 72px tiles: the same fill and outline (an inset 1px shadow), with an `--ink` icon.
- The light theme is unchanged: every rule is scoped to `html[data-theme='dark']`.
- Styles: `src/navigation-dark-highlight.css`, imported in `src/main.jsx` after the global layers. Check: `tests/navigation-dark-highlight.mjs` (`test:ui-audit`): it fails on a literal colour, on a token the dark theme does not redefine (such as `--accent-soft`), on a rule outside the dark theme, or on a glow stronger than 14% `--ink`.

## Last workout's values in empty set cells — November 2026 (#100)
- In an active workout, an empty cell of a set row shows, in light grey, the value the same set had in the previous workout, the weight and the amount alike. Typing replaces the hint; the hint is only a placeholder and is never saved by itself.
- «Previous workout» is the latest completed workout with this exercise (the top row of the «История» table, when a working set was done in it); only its completed sets count. The Nth warm-up takes the Nth warm-up of last time, the Nth working set the Nth working set. A set that had no counterpart, or a field that was empty last time, keeps the dash and the planned reps.
- An exercise asks for the same two numbers every time, so last time's are offered as they were recorded.
- The grey is `--muted` at 75 % opacity, weight 500, the same as the weight × reps rows already used for their placeholders, so it follows the dark theme. Styles: `src/workout-previous-hints.css`.
- One batch for the whole workout (`getPreviousWorkoutSets` in `src/lib/workoutSessions.js`): the 40 latest completed workouts, their exercises, then the completed sets of the latest one per exercise — three requests however many exercises there are. It reloads when an exercise is added or replaced. On a failure the cells simply stay empty, without an error.
- Logic: `src/lib/previousWorkoutHints.js`. Check: `tests/workout-previous-hints.mjs` (`test:ui-audit`). On the active workout stand, `&previous=1` gives every exercise a previous workout; `&contract=bodyweight` turns the second exercise into pull-ups with «доп. кг».

## Weight unit of an exercise: «кг» / «lbs» — November 2026 (#101)
- Pounds are written **«lbs»** everywhere: the switch «Единица измерения веса» of the exercise menu («кг» · «lbs»), the column head and the weight field of a weight × reps row, the weights of «История» and «Фунты (lbs)» in Settings. «lb» is never shown. The stored value of the unit is still `lb` (`localStorage`, `user_app_settings.weight_unit`).
- A weight caption names the unit chosen for the exercise: «кг» becomes «lbs», «кг/шт.» — «lbs/шт.», «помощь, кг» — «помощь, lbs».
- The caption never names a unit the numbers are not in. With «lbs» a row shows its weights in pounds and takes pounds; switching the unit converts the sets of the open workout on screen. Last time's grey values follow the answer to «Пересчитать прошлые тренировки?» (#123, below). Results are stored in kilograms as before, so statistics and the completed workout keep showing kilograms.
- Pounds are stored as kilograms with two decimals, so a number may come back a hundredth off (22.5 lbs → 10.21 kg → 22.51 lbs).
- Logic: `src/lib/weightUnits.js` (`weightUnitLabel` is the only place that spells the unit). Check: `tests/weight-unit-labels.mjs` (`test:ui-audit`).

## «Пересчитать прошлые тренировки?» when the unit is switched — November 2026 (#123)
- A tap on the other unit in «Единица измерения веса» does not change it at once. The exercise menu gives way to a question, «Пересчитать прошлые тренировки?», with the exercise name above it and three ways out: «Да, пересчитать в lbs» (or «в кг»), «Нет, оставить как есть» and «Отмена». The scrim is «Отмена» too. «Отмена» returns to the menu with the old unit; an answer returns to it with the new one. A tap on the unit already chosen asks nothing.
- «Да»: past workouts of the exercise are shown in the new unit, as before the question existed (40 кг → 88.18 lbs).
- «Нет»: past workouts stay in the unit they were done in, and say so wherever they sit beside the new one. Last time's grey value reads «40 кг» in a column of lbs, and «История» shows «40 кг» in «Лучший подход» and writes «кг» under the date of every such workout in its table. Sets done after the answer are in the new unit and carry no unit in the grey value.
- A grey value that names its unit is 14px (`--text-body`) instead of the cell's 16px: a weight cell is 75px wide inside on a 375px phone, «134.99 lbs» needs 78px at 16px and 69px at 14px.
- The sets of the open workout are fields under a column head that names one unit, so they are converted on screen whatever the answer. Nothing stored changes in either case: weights stay in kilograms.
- The unit now belongs to the exercise, not to its card in one workout: the next workout with the exercise opens in the chosen unit. Before, every new workout started in «кг» again. A unit chosen earlier for a card of an open workout still counts.
- The answer is kept on the phone (`localStorage`, `gym-exercise-past-weight-units-v1`), per exercise, as the moments «Нет» was said: `[{ until, unit }]`. A set done before `until` is shown in `unit`; «Да» clears the list. Another phone knows nothing of it and shows past workouts in its own unit.
- The question is the shared `.reorder-scope-card` (as «Куда добавить упражнение?»), so it needs no rules of its own in either theme. Logic: `pastWeightUnit`, `pastUnitPeriodsAfterSwitch` and `withUnitIfOther` in `src/lib/weightUnits.js`; styles: `src/workout-unit-question.css`. Check: `tests/weight-unit-question.mjs` (`test:ui-audit`). On the active workout stand, `&previous=1` gives «История» the same previous workout as the grey values.

## Portrait only: the app stays upright — November 2026 (#102)
- The app is always drawn upright. When the phone is turned on its side the app does not turn with it: every screen looks and scrolls exactly as before, as if the phone had ignored the turn. Both sides work, and turning the phone back changes nothing on screen.
- Only phones: a touch device whose screen is narrower than 600px on its short side. Tablets and computers are not affected.
- An installed Android app is held upright by the system (`"orientation": "portrait"` in the manifest, and `screen.orientation.lock('portrait')` is tried at start). An iPhone gives a web app neither, so its page still turns; then `<html data-portrait-lock>` gets the quarter turn (`90`: the top of the phone points left, `270`: right) and `portrait-lock.css` turns `<body>` back by it. The top of the app keeps clear of the camera cutout (`env(safe-area-inset-left)` or `-right`).
- What the system draws itself still follows the turned phone and lies along its long side: the keyboard, system dialogs, pickers and the share sheet. On an iPhone the home indicator lies along a side edge of the app, and with the top of the phone to the left a swipe back from the left edge starts where the system's own home gesture does; the Back button always works.
- An iPhone reports the turn late (#181, December 2026): in a Home Screen app the events of the turn (`orientationchange`, `resize`) can come while the page still has its upright size, and the size, `100vw` and `100dvh` change a moment later with no event of their own. Checked only at the events, the lock could then stay off and leave the app sideways, on any screen. So after each event the lock looks again on every frame for 1.5 s, once a second besides, and when the app returns from the background (`pageshow`, `visibilitychange`). The turned `<body>` is sized and placed by the size measured at that moment (`--portrait-lock-width` and `--portrait-lock-height` on `<html>`), not by the units. The system's own turn animation cannot be stopped from a web page: the app still turns with the phone for a moment and then stands upright again.
- While the lock is on, `<body>` takes the place of the screen: `position: fixed` layers hang on it, and `#root` scrolls instead of the page. The stylesheets' `vh`/`vw` lengths and `width`/`height` media queries are re-pointed to the turned app for that time and put back after it, so no screen needs rules of its own for the lock.
- For new code: keep `vh`/`vw` lengths in stylesheets, never in inline styles or scripts; do not write `orientation` or `aspect-ratio` media queries; a gesture reads the finger through `appPoint()`, an edge through `appBox()` and the screen height through `appHeight()` of `src/lib/portraitLock.js`, not through `clientX`/`clientY`, `getBoundingClientRect()` and `window.innerHeight`.
- Logic: `src/lib/portraitLock.js`, `src/portrait-lock.css`. Check: `tests/portrait-lock.mjs` (`test:mobile`).

## Leaving a running workout without a pause — November 2026 (#103)
- «Назад» on a running workout (the arrow or the swipe from the left edge) opens the sheet «Выйти из тренировки?» with three actions, top to bottom: «Остаться в тренировке», «Поставить на паузу», «Выйти без паузы». The last one is the primary button (`--ink` plate): the arrow means leaving, and the pause has its own button on the screen.
- «Выйти без паузы» goes to the home screen and sends nothing about the session: it stays active, its time keeps counting, a running rest keeps its end time. The way back is «Продолжить» on the home card «Активная тренировка», for a standalone one too (#221). The reminder after 30 minutes without sets and the automatic finish 3 hours after the start apply as before.
- Typed weights and reps are sent by their rows as the screen closes.
- The sheet is only its title and the three buttons: no caption «Текущая тренировка» above the title and no explanatory note under it. The pause sheet keeps both.
- «Поставить на паузу» in the footer opens the former sheet «Поставить тренировку на паузу?» with «Продолжить сейчас» and «Поставить на паузу»; «Выйти без паузы» appears there only after a failed pause. Both sheets are `.workout-interrupt-confirm` and need no styles of their own.
- Check: `tests/workout-leave-without-pause.mjs` (`test:ui-audit`).

## Home card of a finished workout — November 2026 (#107)
- Before #107 a finished workout kept the black «Тренировка» card and changed only the button text to «Посмотреть результат». Now the card itself changes, so the day reads as done at a glance.
- The card turns light: `--surface` with a 1.5px `--ink` outline (an inset shadow, so its size does not change) and `--ink` text. The black card stays the call to action for a workout still to do; in the dark theme, where every home card is `--surface`, the outline is what sets the finished one apart.
- The label reads «Выполнена» at full strength, with an 18px `--ink` circle and a check mark in `--surface` before it. The title is the same `WorkoutTitle` as in the other states (#74).
- Under the title, the totals of the workout as rows like those of «Питание»: label 12/16 in `--muted` on the left, value 12/16 600 on the right, 6px above and below, a hairline `color-mix(in srgb, var(--ink) 10%, transparent)` between rows. «Время» is whole minutes («52 мин», «1 ч 5 мин», «2 ч»), «Тоннаж» is the number of the result screen («4 850 кг»; from 100 tonnes «124,9 т», which still fits a 375px phone).
- A row with nothing to say is left out: a workout marked done by hand has no time, and bodyweight or cardio sets give no tonnage. With no rows the card is the label, the title and the button.
- The button swaps colours with the card (`--ink` plate, `--surface` text) and reads «Результат»; its `aria-label` is still «Посмотреть результат». It opens the result screen as before.
- The totals are read with the card: the latest completed session of the workout gives the time, its completed sets the tonnage (`tonnageFromSetRows`, the rules of the result screen). If that reading fails, the card shows without rows instead of the error card.
- A workout that is running again («Активная тренировка») keeps the black card.
- Styles: `src/home-workout-done.css`, imported in `src/main.jsx` after `home-summary.css`. Wording: `src/lib/completedWorkoutFacts.js`. Check: `tests/home-workout-done.mjs` (`test:ui-audit`).

## Skipped workout stays skipped — November 2026 (#117)
- On today's home card, «Пропущенная тренировка» with «Перенести на сегодня» offers only the earliest past workout that is still `scheduled`: a day the user simply did not train. A workout skipped on purpose («Пропустить» → «Да, пропустить» in the program schedule) is settled: it no longer comes back to the home screen; before #117 it did, so skipping looked as if it had no effect.
- The skipped workout stays in history: «Пропущена» in the program schedule, and on its own date in the home calendar the card «Пропущенная тренировка» with a disabled «Пропущена» button. It can still be returned to the schedule or marked done with the pencil on that date, or under its row of the «График» tab. Since #223 the next workout usually takes over the day of a skipped one; the home card then shows only that workout.
- Check: `tests/workout-lifecycle-contracts.mjs` (`test:lifecycle`).

## Home calendar: no dot for a missed workout — December 2026 (#237)
- A dot under a date means «done» or «still ahead»: a finished workout on any date, a planned one today or later, and a finished one-off workout on the day it ended.
- A missed workout has no dot, whether it was skipped on purpose («Пропустить», an abandoned session) or its day passed without training; neither has a cancelled one. The dot of an undone workout goes when its day is over, without a reload. A date that also holds a finished workout keeps its dot.
- Only the dot goes. The date still opens the card of the missed workout, and the pencil there returns it to the schedule or marks it done; a skipped workout can also be returned on the «График» tab (#223). Moved to today or later, or marked done, it has a dot again. The «График» tab of the program keeps «Пропущена» and «Просрочена».
- Logic: `calendarWorkoutDates` in `src/lib/homeCalendar.js`. Check: `tests/home-calendar-missed.mjs` (`test:ui-audit`).

## Several workouts on one day — November 2026 (#140)
- A day can hold more than one workout: two programs that meet on a date, or the next workout of a program moved to the day of the previous one. The server now accepts such a move; before #140 it answered «Выберите дату позже предыдущей тренировки программы», so after one finished workout the next could not be done the same day.
- The home card opens on one workout of the day. It is the first one still to do (`scheduled`), in the order of the program, so a finished workout no longer hides the next one. When nothing is left to do, the card opens on the first workout of the day, finished or skipped, as before. A running workout keeps the card as «Активная тренировка».
- Since #142 the other workouts of the day are the other pages of the same card; see «Home «Тренировка» card: a page for each workout of the day».
- Refusals when moving a workout: «Выберите дату не раньше предыдущей тренировки программы.» and «Для переноса только этой тренировки выберите дату не позже следующей. …».
- «Разовая тренировка»: «Добавить упражнение» now takes any exercise the picker shows. Before #140 the server refused every exercise of the shared base, so a one-off workout stayed empty.
- Logic: `pickWorkoutOfDay` in `src/lib/workoutLifecycle.js`, `src/lib/scheduledWorkoutControls.js`. Check: `tests/second-workout-same-day-db.mjs` (`test:lifecycle`).

## Home «Тренировка» card: a page for each workout of the day — November 2026 (#142)
- On a day with more than one workout the «Тренировка» card of the date block becomes pages, one workout on each. Before #142 the card showed one workout and the others were reachable only from the program schedule. A day with one workout, or none, has no carousel and looks as before.
- The pages: the workouts of the programs in the order of the programs, then the one-off workouts («Разовая тренировка») finished that day, in the order they were finished. A one-off workout belongs to the day it ended, as its dot in the calendar does. Before #142 a finished one-off workout never reached the card, so now a day whose only workout is a finished one-off shows it as «Выполнена» instead of «Нет тренировки».
- The card opens on a running workout, otherwise on the first workout still to do (#140); with nothing left to do, on the first page. The page starts over when the date or the list of its workouts changes, not when the data is merely refreshed.
- The page changes by a horizontal swipe and by the dots. The swipe is the one of the advertising banner (#92): at least 45px and clearly horizontal (`|dx| ≥ 1.3 × |dy|`), left for the next page, right for the previous one, the ends wrap around. The card has `touch-action: pan-y`, so a vertical drag that starts on it scrolls the screen. The slide takes 750ms on the banner's curve; with «reduce motion» the page changes at once.
- The page changes by itself every 6 seconds, like the banner, only when no workout of the day awaits an action: all of them are finished or skipped. While a page says «Начать», «Продолжить» or «Перенести на сегодня», the card stays where the user left it, so the button does not slide away from the finger. The countdown restarts after every change and waits while a finger is on the card.
- The dots stand 8px under the card, centred on it: the banner's 10 × 6 slots with a 6px gap, 6px `--muted` dots at 62% and an 18 × 6 `--ink` capsule that glides between the slots. A dot answers on 16 × 20 around itself. Its label is «Тренировка 2 из 3». The dots add 14px to the date block; «Питание» gets a 14px lower margin, so it still ends level with the workout card. Up to 370px, where the two cards stack, the dots stand between them.
- Every page is as tall as the tallest card of the day, so the block does not jump between a card with two rows of totals and a card without them. The pages pass through a window with the 20px corners of the cards, 12px apart.
- The pencil of the date row belongs to the workout on the page in view: it is active on a planned or skipped workout and off on a finished one.
- The pages out of view are `inert` and `aria-hidden`: their buttons take no taps and no focus. The track has a clone of the last page before the first and of the first after the last, as the banner has, so the loop is continuous.
- If the one-off workouts cannot be read, the card shows the program workouts without them; a failure of the program reading gives the error card as before.
- Code: `WorkoutCarousel`, `DailySummary` and `loadDayWorkoutCards` in `src/components/HomeScreen.jsx`; the rules of the first page and of the autoplay in `src/lib/homeWorkoutCarousel.js`; styles in `src/home-workout-carousel.css`, imported in `src/main.jsx` after `home-workout-done.css`. Check: `tests/home-workout-carousel.mjs` (`test:ui-audit`).

## The way back to a one-off workout — December 2026 (#221)
- A one-off workout that is running or paused has a page on the home «Тренировка» card, today and on its own date, and the card opens on it. Before #221 the card read only workouts of programs, so the only way back was «+ Разовая тренировка», which looks like starting a new one.
- The label of a paused workout, one-off or from a program, is «На паузе» instead of «Активная тренировка»: short enough for one line on a 375px phone. The button is «Продолжить» in both cases.
- While a one-off workout is running or paused, the button under the calendar reads «Продолжить разовую тренировку» with a play icon instead of the plus, on every date. It opens that workout and never starts a new one. With nothing running it is «+ Разовая тренировка» as before.
- The pages of program workouts of the day stay as they were; the running one-off comes after them and before the finished ones.
- Logic: `runningWorkoutOfDay` in `src/lib/homeWorkoutCarousel.js`, `src/components/StandaloneWorkoutLauncher.jsx`. Check: `tests/home-workout-carousel.mjs` (`test:ui-audit`).

## Program schedule tab: one list — November 2026 (#119)
- The «График» tab of a running program is the «График тренировок» summary («Осталось N, последняя D декабря») and **one** list, `ProgramScheduleList`. Before #119 the same workouts came twice: a short «date — name» list and, below it, cards with the actions.
- A row is 64px high: a 44px date tile (day over short month), the workout name, and one caption line «status · Цикл N / Этап N · N упражнений». The line never wraps: a part that does not fit is dropped whole, so a 375px phone may lose the exercise count on a long status.
- Status is read twice, by the tile and by the word. Done: filled tile (`--ink`) and «Выполнена». Overdue: warm tile and «Просрочена». Skipped and cancelled: the row at 60% opacity with «Пропущена» / «Отменена». A workout planned for today or later has a neutral tile (`--surface-2`) and no status word: its date says it.
- Actions live under the row and open by tapping it (chevron, `aria-expanded`), one row at a time. No row is open from the start. A planned or overdue row: «Сделать сегодня» (not on today's) and «Пропустить» side by side, then «Перенести на другую дату» and «Отметить выполненной»; a done row: «Посмотреть / изменить веса»; a skipped row: «Вернуть на сегодня» and «Отметить выполненной». Cancelled rows do not open. «Перенести на другую дату» replaces the buttons inside the same row with the date and then the question of what moves (#292, see below), «Пропустить» opens a sheet (#223).
- Buttons are 44px high. Colours are theme tokens, so the list follows the dark theme; the only literals are the `--schedule-*` warm and danger tones in `src/program-schedule-list.css`, with dark values under `html[data-theme='dark']`.
- Class names start with `owned-schedule-`: `program-schedule-list` and `program-schedule-error` belong to the create-program schedule screens.
- Check: `tests/program-schedule-single-list.mjs` (`test:ui-audit`).

## Order of the workouts of a program — December 2026 (#223)
- The workouts still to do are a queue that stands on the dates of the plan: changing the order moves the workouts along the dates, the dates stay. There is no separate mode and no confirmation step; every change is followed by a message with «Вернуть», which takes it back.
- Home, today's card: the ⇄ button (a 28px plate in the top right corner, level with the label, with a 44px touch area) opens «Что делаем сегодня?» with the nearest workout of every other name. A tap puts it on today, the others shift by one. It is shown only when there is something to choose. An overdue workout offered for today has it too; that workout then stays overdue.
- Home, the card of a later date: «Сделать сегодня» instead of «Начать». If today has no workout, only the chosen one moves and the others keep their dates.
- «Пропустить» asks «Только один раз» or «До конца программы». Since #291 both are one line, 38px high, with nothing under them. The second drops every workout of the skipped name that is still to do, with no list to tick; it is offered only while a workout of another name stays in the plan. The rest move up to the freed dates, so the program gets shorter. A skipped overdue workout frees nothing.
- «График»: every workout from today on has a grip that is always visible. A dragged row is inserted, the rows between shift by one, and the date tiles show the result while the finger is still down. The arrow keys move a row by one place. Done and skipped rows are folded into «Выполненные и пропущенные: N» above the plan.
- The message is dark in both themes and goes after 10 seconds. On the home screen it stands at the top: at the bottom it would cover «Начать».
- A skipped workout takes no day: it neither blocks a move nor shifts the dates when the program is saved. Since #293 the plan changes during a running workout too; only that workout keeps its day (see below).
- Code: `src/components/WorkoutOrder.jsx`, `src/lib/workoutOrder.js`, `src/workout-order.css`, migration `20261216180000_flexible_workout_order.sql`. Checks: `tests/program-schedule-order.mjs` (`test:ui-audit`), `tests/flexible-workout-order-db.mjs` (`test:lifecycle`).

## The plan during a running workout — December 2026 (#293)
- An error report from a phone: «Сделать сегодня» on a later day was refused by the server while another workout of the program went on («Cannot change the schedule during an active workout»), and so was every change of the plan: the pencil on the home card, «Перенести», «Пропустить», dragging in «График», «Вернуть».
- «Сделать сегодня» during a workout opens the sheet «Сейчас идёт «X»» («"X" на паузе» for a paused one) with two buttons and no text: «Завершить и начать «Y»» and the outlined «Вернуться к «X»». «Завершить» finishes X with its sets; an X with no recorded set is not saved at all: its session is deleted and it goes back to the plan as if never started. Y is then put on today, started and opened. The scrim closes the sheet.
- Every other change of the future workouts goes through during a workout, with no sheet. Only the workout going on keeps its day and status: a change that would move it is refused with «Тренировку, которая сейчас идёт, перенести нельзя.» Its place in the order may change (a skipped workout steps in front of it).
- The sheet of the pencil, step one: the workout card, «Новая дата» (14px 600) and one row of three equal choices, «Сегодня» / «Завтра» / «Другое», 44px, 14px 600 (12px below 341px, so «30 сентября» fits). The chosen one is filled with `--ink`; «Другое» holds the phone's date picker under its label and then shows the chosen day («26 декабря») instead of its icon; a choice equal to the current date is disabled. «Продолжить» waits for a new date. «✓ Отметить выполненной» is the outlined button under it, only for today's or a past workout.
- Step two «Что именно подвинуть?»: the card reads «23 декабря 2026 → 22 декабря 2026»; «Только эту тренировку» and «Эту и все оставшиеся» have no descriptions, and no helper text is left in either step. «← Изменить дату» is one 44px text line (it was squeezed into the 32px icon size of `control-sizes.css`).
- The sheet takes the colours of the theme (`--surface`, `--bg`, `--ink`, `--line`, `--muted`).
- Code: `src/components/WorkoutOrder.jsx` (`RunningSheet`, `finishFirst`), `discardUnrecordedWorkout` in `src/lib/workoutSessions.js`, `ScheduleEditModal` in `src/components/HomeScreen.jsx`, `src/home-schedule-edit.css`, migration `20261221120000_edit_plan_during_workout.sql`. Checks: `tests/plan-during-workout.mjs` (`test:ui-audit`), `tests/edit-plan-during-workout-db.mjs` (`test:lifecycle`), journeys Г5 and Г7 of the tester.

## Date fields and the move to another date — December 2026 (#292)
- A date field is an ordinary field: 32px high, corner 10, 14px, as wide as what holds it and never wider. On an iPhone the native control was its own pill, sized as a content box, and stuck out of its panel («Новая дата» of «График»). One rule in `src/control-sizes.css` drops the native look for every `input[type='date']`; the phone still opens its own calendar. The only exception is the invisible field under «Другое» of the home sheet. A new date field needs no styles of its own.
- «График» → «Перенести на другую дату», step one: «Новая дата», the field, «Отмена» and «Продолжить». The date alone moves nothing, and «Продолжить» waits for a date other than the current one. No helper text.
- Step two: «Что подвинуть на 30 декабря?», then «Только эту тренировку» and «Эту и все оставшиеся», one line each with nothing under them, and the text button «← Изменить дату». The last workout of the plan has nothing after it: step one ends with «Сохранить» and there is no question.
- «Только эту тренировку» moves that workout alone to any day from today on. It steps over the workouts it passes and they keep their dates; two workouts on one day stay in the order they had. The same holds for «Только эту тренировку» of the home pencil sheet, which used to refuse a date after the next workout.
- «Эту и все оставшиеся» moves the workout and recounts the ones after it by the rhythm of the program, so on a Пн/Ср/Пт or Вт/Чт/Сб program it takes only those weekdays; one workout moved alone takes any day.
- After either move the dark message of the order changes says «Перенесли на 30 декабря: «Зал 2»» or «Перенесли с 30 декабря: «Зал 2» и все оставшиеся», with «Вернуть» for 10 seconds. A refusal is said in the same place and the row stays open.
- No change of the server: one workout is written as an arrangement (`arrange_scheduled_workouts`), which answers with the plan as it was; before «все оставшиеся» the app keeps that plan itself.
- Code: `moveWorkoutToDate` in `src/lib/scheduledWorkoutControls.js`, `singleMoveArrangement` and `tailBeforeMove` in `src/lib/workoutOrder.js`, `reschedule` of `src/lib/useWorkoutOrder.js`, `src/components/ProgramScheduleList.jsx`. Checks: `tests/date-field-and-date-move.mjs` (`test:ui-audit`), `tests/single-workout-date-move-db.mjs` (`test:lifecycle`), journey П11 of the tester.

## Program detail bottom bar on the dark theme — November 2026
- The fixed bar under a program («Редактировать программу», «Начать программу», and «Присоединиться к программе» in the catalog) was a white strip with an unreadable label on the dark theme: the bar is a literal white, its filled buttons write `#fff` on `--ink`, and the secondary button sits on `--accent-soft`, which the dark theme does not redefine.
- On the dark theme the bar is `--surface` at 96% over the blur. A filled button stays an `--ink` plate and writes `--surface`. With two actions, «Редактировать программу» is the secondary one: `--ink` at 14% over `--surface` with `--ink` text, the same dimmed plate as the active tiles of #96.
- Only the dark theme is overridden, in `src/program-footer-dark.css` (imported in `main.jsx`); the light theme is unchanged.
- Check: `tests/program-footer-dark.mjs` (`test:ui-audit`).

## Notes from earlier workouts in an active workout — November 2026 (#124)
- Since December 2026 the button and the sheet «Прошлые заметки» are gone: the notes stand in «История», each under its workout. The grey note in the empty field stays.
- A note written on an exercise used to be seen only in the workout it was written in. Now the empty note field shows the last one in grey instead of «…», the way an empty weight cell shows last time's weight (#100). It is only a hint: typing replaces it and it is never saved by itself.
- «Last» is the newest completed workout in which the exercise has a note that is not empty, however long ago: a seat setting written months back still shows. Abandoned workouts and the open one do not count.
- Beside the field sits a 36px button with a page of notes and a clock turning back (`NotesHistoryIcon`, `aria-label` «Прошлые заметки»). It is a filled tile (`--surface-2`, 10px radius) like the other card buttons, as high as the one-line field and level with it under the caption «Заметка». Its icon is `--ink` when the exercise has past notes and `--muted` when it has none.
- The button opens the sheet «Прошлые заметки» (the shared `.workout-modal-card`): every note of the exercise from completed workouts, newest first, each in full under its date, in one bordered list. Without notes it says «В прошлых тренировках заметок к этому упражнению нет.» «История» is unchanged and still shows results only.
- The grey note is one line: a longer one, or one with line breaks, ends in an ellipsis, so the empty field keeps its 36px and the card its height. The sheet always has the note in full. A field being typed in grows as before.
- The grey note is an element laid over the field (`.exercise-card-note-last`), not the field's placeholder: a textarea cannot end its placeholder in an ellipsis. It starts where the field's own text starts, is `--muted` at 75 % opacity and weight 500 like the grey weights, in the field's 16px, and lets taps through; the field's «…» is transparent under it.
- One request for the whole workout (`getPastExerciseNotes` in `src/lib/workoutSessions.js`), reloaded when an exercise is added or replaced. On a failure the field keeps «…» without an error; a tap on the button then asks again and shows «Не удалось загрузить прошлые заметки.» if that fails too.
- Styles: `src/workout-past-notes.css`, type scale and theme tokens only. Check: `tests/workout-past-notes.mjs` (`test:ui-audit`). On the active workout stand, `&previous=1` gives the first exercise three past notes and the second a long one; `&notes=fail` makes every load fail until `window.__notesOnline = true` is set.

## «История» of an exercise: one table of past workouts — December 2026 (#160)
- «История» used to show the best set and the previous workout only. It is now one table of the completed workouts with the exercise: a row is a workout, newest first; a column is a working set; a cell is the weight (14/20 700) over the reps (12/16, `--muted`). Warm-ups are not listed. The «Предыдущий результат» block is gone: the previous workout is the top row, its date in `--ink` 700.
- Progress is read down a column: a value that grew since the workout before (the row under it) is green with «↑». «Grew» means more weight, or the same weight and more reps; the other kinds grow by the rule of their record (#206, below): less help, more seconds, more steps. Only sets measured the same way are compared: never a per-dumbbell weight with a whole load, never help with a lifted weight. The green is `--workout-progress` (`#2e9e57` mixed into `--ink`), so it reads on both themes.
- The sheet never scrolls. The table starts with eight workouts and gives up its oldest row while the sheet (78dvh) would have to scroll: six rows on a 375 × 667 phone, eight from 812px of height, four at 600px; a change of the screen height fits it anew. A long exercise name takes two lines at most. «Лучший подход» is one 40px line («70 кг × 10 · 22 ноября») instead of the tall card; a longer result («помощь 45 кг × 8 · 17 декабря») takes a second line on a narrow phone.
- Older workouts are reached with «‹ Раньше» under the table, «Позже ›» goes back; between them, the dates on screen («21 окт – 25 нояб»). The oldest page is a full one too, so the sheet keeps its height. The pager is absent while every workout fits. The sheet is anchored to the bottom, so the buttons stay in place.
- Dates: «22 нояб» in the table and «28.10.25» for another year; «22 ноября» beside the best set.
- The unit is named once, in the caption over the table («Рабочие подходы · вес, кг × повторы»; «вес одного снаряда» for dumbbells and kettlebells; «доп. вес», «помощь» and «× шаги» for those kinds); the cells carry bare numbers. A workout kept in another unit (#123) has that unit under its date. Machine and execution settings of a set are not shown here.
- Up to four sets a workout the cells are roomy. Five: 12px type. Six and seven: also a 54px date column and no arrows, green alone. Eight and more: 11px.
- A workout without a completed working set has no row. An exercise never done in a completed workout shows «Это упражнение ещё не выполнялось в завершённой тренировке.»
- No extra request: `getExerciseHistorySummary` in `src/lib/workoutSessions.js` already loads the completed sets of every completed workout to find the best one, and now returns them as `workouts` beside `best`.
- Logic: `src/lib/exerciseHistoryTable.js`. Styles: `src/workout-exercise-history.css`; the rules of the old block were removed. Check: `tests/workout-exercise-history.mjs` (`test:ui-audit`). On the active workout stand, `&previous=1` gives every exercise twelve past workouts; `&earlier=N` and `&historysets=N` change their number and length.

## Workout result opens at its top — November 2026 (#125)
- After «Завершить тренировку» the result («Вы сделали это!») used to open scrolled down: the last rows of the exercise table, «Изменить дату и веса» and «Поделиться», with the title, the date, the time and the tonnage out of sight above.
- The plan, the running workout and the result take turns inside one `.phone`, the only scroll container of the workout, so the result inherited the scroll of the exercise list, which is usually at its end when the workout is finished.
- Rule: every state of the workout screen opens at its top. `LoadedWorkout` in `src/components/workout-session/LoadedWorkout.jsx` puts `.phone` back to `scrollTop = 0` whenever `entry.mode` changes, in a layout effect, so the bottom is never painted first. The workout's `.phone` has `scroll-behavior: auto`, so nothing is animated.
- What does not move: saving «Изменить дату и веса» reloads the result in the same state and keeps the scroll, and the exercise information still returns the list to where it was (#65).
- Check: `tests/workout-result-opens-at-top.mjs` (`test:ui-audit`). On the active workout stand: scroll the list to its end and tap «Завершить тренировку».

## Exercise list: separators in the muscle line — November 2026 (#127)
- Under an exercise name in «Упражнения» → «База» (and in every exercise picker that shares `ExerciseMuscleTagLine`: the program constructor, «Добавить упражнение» and «Заменить» in a workout) the groups and the equipment were separated by a middle dot drawn by CSS at the start of each tag, so it stuck to the word before it: «Трицепс· Грудные· Передняя дельта· Свой вес».
- Now the muscle groups are a comma list, and a thin vertical line (1px, `--muted` at 50 % over the surface, 7px on each side) stands between the muscles and the equipment: «Трицепс, Грудные, Передняя дельта | Свой вес». A second implement from the default variation follows the first after a comma: «Свой вес, Штанга». An own exercise without equipment shows only its groups, with no line.
- The separators are still drawn by CSS in `src/exercise-library-picker.css` from the tag classes (`is-secondary`, `is-equipment`, `is-equipment-extra`); the component writes no separator characters, so the two-line clamp and the aria-label are unchanged.
- Check: `tests/exercise-tag-separators.mjs` (`test:ui-audit`).

## «Подключение программы»: the start date field fits its card — November 2026 (#138)
- On an iPhone the «Дата начала» field in «Дата первой тренировки» was wider than its card: it started level with «Первая тренировка» and ended about 8px past the card's right edge.
- Cause: iOS draws `input[type="date"]` as its own pill and sizes it as a content box, so `width: 100%` plus the 12px side padding is wider than the card. Desktop browsers and Android keep the border box, so the stand looked right.
- Rule for a date field inside a card: drop the native appearance (`-webkit-appearance: none; appearance: none`), keep `box-sizing: border-box`, `width: 100%`, `min-width: 0`, `max-width: 100%`, and give the grid around it a `minmax(0,1fr)` column. The field keeps its own look from the tokens: 48px high, `--surface-2`, `--line` border, `--radius-md`. `display: flex` with `align-items: center` keeps the date vertically centred, and `::-webkit-date-and-time-value` is left-aligned with no margin, so the date starts where the «Первая тренировка» text starts (iOS centres it by default).
- The rules live in `src/join-ready-program.css`. Step 3 of the program constructor has had the same fix since August (`src/create-program-schedule-scroll-fix.css`).
- Check: `tests/join-date-field-fit.mjs` (`test:ui-audit`). The overflow itself shows only on an iPhone.

## «Подключение программы» on the dark theme — November 2026
- On the dark theme the screen had light blocks with unreadable text: the bottom bar was a light strip and «Подключить программу» had no visible label, «Первая тренировка» was a light block with light text, the save error was a near-white box, and the weekday hint under the date was a dark red on a dark card.
- Cause: the bar is a literal light grey and its button writes `#fff` on `--ink`, a disabled button is a literal `#d7d7d2`, «Первая тренировка» sits on `--accent-soft`, which the dark theme does not redefine, and both error messages use literal reds meant for a white card.
- On the dark theme the bar is `--surface` at 96% over the blur, and «Подключить программу» stays an `--ink` plate and writes `--surface`, as on the program detail bar. The quiet plates are `--ink` at 14% over `--surface`: «Первая тренировка» with `--ink` text, a disabled button with `--muted` text. Errors use the dark red of the program schedule list (`#e9958a`, kept in `--join-danger`): the hint under the date as text, the save error as text on a plate tinted 14% with a 40% border.
- Only the dark theme and only this screen are overridden, in `src/join-program-dark.css` (imported in `main.jsx`); the light theme is unchanged. The steps of the program constructor use the same bar and still show it light on the dark theme.
- Check: `tests/join-program-dark.mjs` (`test:ui-audit`).
## Unsaved sets — November 2026 (#147), gone in December 2026 (#206)
- There is no unconfirmed set any more, no «Не записан подход…» and no «Отменить» under a row: every set is saved as it is typed (the owner's decision). Finishing, pausing, leaving, adding or replacing an exercise first sends what was typed last (`flushPendingSetEdits` in `src/lib/resultDraftGuard.js`) and stops only when a save fails (#179).

## A set that failed to save is marked in its row — December 2026 (#179)
- Weight × reps rows save by themselves and on ✓. A failure used to show «Не удалось сохранить подход. Нет связи с сервером…» in the footer only, with nothing about the set.
- Now the row itself shows it, without text: a plate tinted 10% with `--workout-danger`, fields on `--surface`, and a red **↻** in place of ✓ (`.exercise-set-row.unsaved`). ↻ repeats what did not reach the server, the ✓ or the typed values; it is dimmed while saving. Screen readers get «Подход не сохранён, повторить». The row keeps its height. The owner chose this over a line under the row and a message in the footer.
- An unticked set whose typed values alone did not get through is tinted but keeps ✓, outlined in red: the tap sends the values too, and ↻ there would leave the set unticked.
- The mark stays until the set is saved or deleted; other actions on the screen do not wipe it. A ✓ that failed is not considered saved when only the values get through after it.
- When the connection comes back, the app returns to the screen, or the workout is paused or finished, everything unsaved is sent again, a failed ✓ included; this does not start the rest timer.
- Words are left for two cases. Finishing, adding or replacing an exercise over unsaved sets names them: «Не сохранён подход 3 в упражнении «…». Нет связи с сервером. Проверьте интернет и повторите.», several: «Не сохранены подходы: «…» — 1, 3; «…» — 2.» Values the server refuses show «Не сохранён подход 2 в упражнении «…». Проверьте вес и повторы: значение вне допустимого диапазона.» in the footer, because repeating them cannot help. In a superset the number is that of the round.
- Logic: `src/lib/setSaveFailures.js`; styles: `src/workout-set-save-error.css`. Check: `tests/workout-set-save-error.mjs` (`test:ui-audit`). On the active workout stand: `&save=fail`, then `window.__saveOnline = true`.

## ✓ on an empty set: last time's values, or a mark in the row — December 2026 (#289)
- ✓ on a set whose reps were empty wrote «Укажите количество повторений перед завершением подхода.» in the footer, far from the row, although the row showed last time's weight and reps in grey (#100).
- Now ✓ records what the empty cells show in grey: an empty weight takes last time's weight, empty reps take last time's reps, or the planned reps when the set has no last time. A typed value is never replaced, a typed 0 included. The values appear in the cells as if typed, the set is ticked and its rest starts. Taking ✓ off leaves them in the cells.
- The weight is carried in kilograms, as it is stored, and shown in the unit of the exercise: a hint «40 кг» in a column of lbs becomes 88.18.
- Only a set with no reps to record is refused: nothing typed and nothing in grey (a set added with «+ Подход» that last time did not have), or a typed 0. The row itself shows it, without text (`.exercise-set-row.unfilled`): the plate tinted 10% with `--workout-danger` of a set that did not reach the server (#179), fields on `--surface`. ✓ stays ✓, in its usual colours: there is nothing to repeat. The footer says nothing. Typing into the row takes the mark off. Screen readers get «Подход пуст: введите повторы» («секунды», «шаги» by the exercise) on ✓ and `aria-invalid` on the reps field.
- A ✓ that then fails to save keeps the filled values in the row and gets ↻ of #179.
- Logic: `fillEmptyFromHints`, `rowHints` in `src/lib/previousWorkoutHints.js`; row: `src/components/workout-session/SetRow.jsx`; styles: `src/workout-set-unfilled.css`. Check: `tests/workout-set-unfilled.mjs` (`test:ui-audit`); the tester's scenario «галочка без ввода» and path Т28 of the main journey. On the active workout stand: `&previous=1&sets=5`.

## Rest timer: sound signals — November 2026 (#148), heard through music — December 2026 (#159)
- A running rest gives two sound signals. When the display reaches «0:15», the moment the bar turns red (#63): one tone, 1760 Hz for 0.32 s. At «0:00», together with the vibration: three rising tones, 1760, 2093 and 2637 Hz, 0.98 s in all. One against three, so they are told apart without looking at the phone.
- The warning marks the moment the display reaches «0:15» and nothing else. A rest of 15 seconds or less starts silently. «−30 сек» that lands below «0:14» skips it. «+30 сек» in the last seconds moves it: it sounds again when the longer rest reaches «0:15». A page that comes back from the background deep in the last seconds, or after the end, stays quiet, like the vibration.
- The signals are synthesized with Web Audio, with a short fade in and out. There are no audio files, so they work offline; the loudness is the media volume of the phone.
- They are built to be heard through music in the headphones (#159). The first version was not: a bare 880 Hz sine at half scale, 0.16 s for the warning. Each tone is now its pitch plus a quieter octave above it (`REST_TONE_PARTIALS`, levels 0.72 and 0.18): together they peak at 0.8 of full scale, the most the output gives without clipping, and a tone with an overtone does not blend into music like one more note. The pitches sit at 1.7–2.7 kHz, above the body of the music and where hearing is keen; no tone is shorter than 0.2 s. Do not make the signals quieter, lower or shorter without listening to them through music.
- The output follows the page (#159): `syncRestSoundToPage` suspends it when the page is hidden and resumes it on the return. Left to the phone, an iPhone can hand the output back silent while it still reports «running» (WebKit bugs 276687 and 291892), and a look into the music player between two sets is enough for that. A tone caught halfway by the background is cut off, so it does not finish out of nowhere after the return.
- The rest follows the tap on «✓», not the server (#186). When saving the set fails, on a slow connection with a VPN for one, the set goes back to unmarked with its error, while the countdown and both signals go on. Tapping «✓» again continues the same rest (`startRestOfSet`) instead of starting it from the beginning. Before #186 a failed save removed the countdown up to 20 seconds after the tap, so no signal came. Taking the mark off still stops the rest.
- An output that says «running» while its clock stands still (WebKit bug 276016) is suspended and resumed once: 0.25 s after the return to the page and after each signal (`reviveStalledOutput`). The tones waiting on it then play (#186).
- A phone plays no sound before the page is touched, and takes the output away in the background. Every tap on the active workout opens it again (`primeRestSound`), so by the time a rest runs, the tap that completed the set or started the timer has already done it. A rest restored after a reload is silent until the first tap.
- What the browser cannot do: with the screen locked or the app in the background the page is suspended and nothing sounds. The app does not change how the phone mixes the signal (`navigator.audioSession` is left alone, and no audio element is used): it plays over the music of another app, and an iPhone in silent mode mutes it. This is on purpose (#159): on an iPhone a page has no way to sound in silent mode and leave the music alone. The `playback` session type and any audio element ignore the silent switch but stop the other app's music, which does not start again by itself; `transient` is the same as `ambient`. A signal that must sound in silent mode is a product decision with that price. On Android Chrome the signal is mixed into the music without lowering it; a short audio element would lower the music there, which is not used yet.
- There is no switch for the sound yet. The «Авто» mark and the stop cross work as before and are silent.
- Sound: `src/lib/restTimerSounds.js` (`REST_SIGNALS`, `REST_TONE_PARTIALS`, `primeRestSound`, `syncRestSoundToPage`, `playRestSignal`); timing: `shouldAlertRestEnding` and `shouldAlertRestEnd` in `src/lib/workoutTimers.js`; wiring: `RestCountdown` in `src/components/workout-session/RestTimerDock.jsx` and `ActiveWorkout` in `src/components/workout-session/ActiveWorkout.jsx`. Check: `tests/rest-timer-sounds.mjs` (`test:workout-ui`). The stands are silent, so that checks on a computer do not beep: `tests/ui/stand-rest-sounds.js` replaces the player and lists what the screen asked to play in `window.__restSignals`. To hear the signals, open the active workout stand with `&sound=1`, choose a 30-second rest in the exercise menu («⋯») and start the timer: the warning comes after 15 seconds, the end after 30.

## Technique animations of the legs exercises — December 2026 (#116)
- Every exercise of the sheet «Упражнения (Ноги)» has a generated animation of its technique, and every combination of its variation options has its own: 406 variations, each drawn for the light and for the dark theme (812 files, about 140 MB).
- Where: the media block of the exercise screen (`ExerciseDetailsContent`: Training → Exercises and the exercise information of a running workout). An uploaded video of the exercise or of the chosen option comes first; the animation fills the place only when there is none, so «Видео пока нет» no longer shows for these exercises.
- Choosing an option under «Вариации» swaps the animation at once. Switching the theme swaps it too: `useAppTheme` follows `<html data-theme>`.
- The picture is 4:3 (720×540), an animated WebP that loops in about two seconds; a hold (a plank, a wall sit) is a single still. Its background is exactly the card colour of the theme (`--surface`: `#ffffff` / `#1b1c19`), so it sits flush in `.training-exercise-detail-video`; `img.is-generated` keeps the 4:3 place before the file loads.
- The figure is a 3D athlete drawn as anatomy in grey: the working muscles are red, the rest is light grey; translucent shorts and trainers. Equipment is neutral dark grey. The frames carry no captions, arrows or logos.
- Files: `public/assets/exercise-animations/<sheet row>-<option indexes>-<theme>.webp`. The option indexes follow the axes of the sheet, listed in `src/lib/exerciseAnimationManifest.js` (written by the generator). Options are matched by their labels: for an option the generator does not know the screen shows the placeholder, never the animation of another variation.
- The files are not in the service worker and are not preloaded: the screen asks for the one file of the chosen variation and theme (about 170 KB on average, 450 KB at most).
- How they are made: `scripts/exercise-gifs/` describes every movement (Python: where the pelvis, the feet and the hands are at each moment, and the equipment), and `scripts/exercise-gifs/blender/` puts those poses on a rigged model of an athlete in Blender, renders the frames and writes the files. The model is not in the repository; the README of the generator says what a run needs. For a new or changed exercise: describe the movement in `catalog.py`, draw its variations, and write the manifest again with `build.py --manifest src/lib/exerciseAnimationManifest.js`.
- Logic: `src/lib/exerciseAnimations.js`, `src/lib/useAppTheme.js`. Check: `tests/exercise-animations.mjs` (`test:ui-audit`).

### «Приседания из ямы»: a belt or a machine — December 2026 (#280, #282)
- «Приседания из ямы» is the common name of the belt squat (the owner's word). The card of the base that was «Приседания с поясным отягощением» (catalogue number 11, `rebuild_legs_12`) carries this name, so a person who looks for it finds the card with its animation instead of making an exercise of their own: a person's own exercise never has a generated animation.
- The card has a second choice, «Оборудование»: «пояс» (two elevations, the weight on the belt: what the card was) and «тренажёр» (the lever belt squat machine: a platform with a slot, the belt on a chain to a plate-loaded lever, handles in front). It stands after «Постановка ног» and starts with «пояс», so a program or a workout that already uses the card means what it meant. Each option has its own tag («Пояс с отягощением», «Тренажёр») and its own technique text. With «тренажёр» chosen the screen shows both tags, «Пояс с отягощением» and «Тренажёр» (the owner's choice: the belt is worn in the machine too).
- Animations: the clips drawn for the belt keep their files (`12-0`, `12-1`) and belong to «пояс» only (`fixed` in `src/lib/exerciseAnimationBindings.js`); the machine has a render key of its own, `12-machine` (`alternates`), with files `12-machine-<stance>-<theme>.webp`. Both stances have their own machine animation in both themes. The camera yaw is 24° for the machine and 38° for the belt. The torso leans forward 24° at the bottom of the machine squat. When the user changes stance or opens a saved machine variation, the screen keeps the machine instructions and includes the stance cue from `technique_change`.
- Search: the old name stays a hidden search name of the card (`exercise_aliases`), so «пояс» goes on finding it.
- On the server the name, the choice and the copies of the old catalogue name in programs and workouts change through `supabase/migrations/20261223120000_pit_squat_machine_option.sql`; the Google sheet needs the same name and options, or a later synchronisation brings the old card back. Check: `tests/pit-squat-machine-option-db.mjs` (`test:catalog-db`).

## Supersets — December 2026 (#168)
- A superset is two or more exercises of one workout done in rounds: one set of each in turn, then the rest. So every member has the same number of sets (the rounds), each member has its own reps for every round, and the group has one rest. There is no rest inside a round. A program never sets a weight: it is entered in every workout, and the empty field shows the last result in grey (#100).
- Workout editor of a program: «Добавить суперсет» stands under «Добавить упражнение». It opens the library with several exercises to tick; «Готово · N» is active from two. In the workout's list a superset is one folded card: «Суперсет · 3 круга · отдых 1 мин 30 с» and the names of its members. A tap opens the «Суперсет» screen.
- The «Суперсет» screen is built like the exercise card of an active workout: 32px controls, 40px rows, type 10/12/14/16. On top «Кругов» with − and + (1–20) and «Отдых после круга»: a list (Без отдыха, 30 с, 1 мин, 1 мин 30 с, 2 мин, 3 мин) with «Своё время…», which opens a field for «1:45» or seconds, up to an hour. Then one card per member: its place and muscle group, the name, ↑ ↓ and the bin, the «Как выполнять» line and the reps of every round in one row. «+ Упражнение» opens the library again. The bin in the header deletes the superset with its exercises after a confirmation. A superset left with one exercise becomes that ordinary exercise, without a message. There is no «Разделить» and no toast: the owner removed both.
- «Как выполнять» (grip, stance, bench angle) can be planned for every exercise of a program, in a superset or not: one line under the name that opens the «Настройки выполнения» sheet of the workout. A workout starts with the planned values and they can be changed there. Machines are not planned: they belong to the user.
- Active workout: a superset is one card with a 1.5px `--ink` border. Head: «Суперсет · N кругов» and «отдых после круга …». Then the members with their marks «A1», «A2» (the letter is the superset's place among the supersets of the workout), each with its «⋯» menu and its settings lines. Then «Круг 1», «Круг 2»…: a row per member; the next set to do has an `--ink` outline. Completing a set inside a round starts no timer; the set that closes a round starts the superset's rest («Отдых · Суперсет»). «+ Круг» adds a set to every member; the history button and the note are per member.
- Elsewhere: the plan before the start and the report after the workout mark members «Суперсет A1»; the program screen shows a superset as one numbered row with its members under «Суперсет · 3 круга · отдых …».
- Data: `superset_group`, `superset_rest_seconds` and `configuration` on `program_workout_exercises`, `scheduled_workout_exercises` and `workout_session_exercises`; a trigger copies them down when a workout is planned and started, so sharing, editing a running program and the catalog carry them. Members of a group must stand next to each other and be at least two. A program without supersets is saved and read as before.
- Import from the trainers' sheet: `scripts/import-supersets.mjs` reads the CSV exports of «Импорт — суперсеты» and «Импорт — упражнения» and a dump of `catalog_programs`, and writes a report and an SQL file; it applies nothing. A superset is loaded only when every member is «Готово» and has an exercise of the base.
- Logic: `src/lib/programSupersets.js`, `src/lib/workoutSupersets.js`; screens: `src/components/ProgramSupersetEditor.jsx`, `CreateProgramCycleScreen.jsx`, `workout-session/ActiveWorkout.jsx`, `ProgramWorkoutBlock.jsx`; styles: `src/create-program-superset.css`, `src/workout-superset.css`. Checks: `tests/supersets-db.mjs` (`test:lifecycle`), `tests/supersets-helpers.mjs` and `tests/supersets-ui.mjs` (`test:ui-audit`). On the active workout stand open `&superset=1&contract=1&previous=1`.

## Program builder on the dark theme — December 2026 (found with #168)
- The screens of «Создать программу» (the steps, the workout editor, the exercise pickers, the superset screen) kept light pieces on the dark theme: the bottom bar was a white strip with an unreadable button, the sets table of an exercise was a white block inside a dark card, and the numbers of workouts and exercises, «Открыть», the summary tags, the cover icon and the small plates of the exercise library were light plates with light text.
- Now the bar takes `--surface`, filled controls (the bar's button, the plus of «Добавить упражнение», «Добавить суперсет» and «Создать упражнение») write `--surface` on `--ink`, a disabled button and the quiet plates are `--ink` at 14% over `--surface`, and the sets table is `--ink` at 5% over `--surface`. The same recipe as the program detail bar and the join screen.
- Only `html[data-theme='dark'] .create-program-phone …` rules: the light theme is unchanged. No literal colours.
- Styles: `src/create-program-dark.css`, imported in `main.jsx` after the global layers. Check: `tests/create-program-dark.mjs` (`test:ui-audit`).

## Exercise search: names and tags, whole words — December 2026 (#172)
- The search field of the exercise lists («Упражнения» → «База» and «Мои», the exercise pickers of the program constructor, «Добавить упражнение» and «Заменить» in a workout) finds an exercise by three things only: its name, its hidden search names (`exercise_aliases`: «скаллкрашер», «leg press») and its tags, the muscles and the equipment written under the name.
- The description is not searched, nor are the secondary muscles that are not among the tags. Before #172 they were, and the query was looked for as letters anywhere in that text: «разгибания» listed 69 of 347 exercises, 39 of them only because their description mentions «разгибание» (push-ups, Romanian deadlifts, leg presses). A result must be explainable by what the card shows.
- A query word matches a whole word, not letters inside one: «жим» no longer lists «Отжимания», «сгибания» no longer lists «Разгибания».
- Word forms are the same word: «разгибания», «разгибание» and «разгибаний» give one list, so does «гантели» / «гантелями». `exerciseSearchStem` cuts the vowel and case endings of a Russian word and never leaves fewer than three letters; Latin words are compared as typed.
- A word that is still being typed matches by its beginning («разг» → «Разгибания…»), so the list narrows with every letter and does not blink.
- Several words: each must be found, in any order and in any of the three places («жим лежа», «разгибания рук», «press bench»).
- «Группа мышц», «Оборудование» and «Тип движения» narrow the list as before; the movement type is a filter and is not searched as text.
- A hidden name is a search word of its exercise, so it decides what a query lists. The eight hyperextensions carried «разгибания спины» and came up for «разгибания»; the owner wanted the extensions only, and `20261207120000_drop_back_extension_search_alias.sql` removes that name. They are found by «гиперэкстензия». When adding a hidden name, check which common queries its words will now answer.
- Logic: `exerciseMatchesSearch`, `exerciseSearchStem` and `filterExerciseList` in `src/lib/exerciseLibrary.js`. Check: `tests/exercise-search-relevance.mjs` (`test:catalog-db`), which runs the search over the five sheets of the base.

## Exercise filters are linked — December 2026 (#254)
- «Грудные» + «Штанга» + «Присед» could be chosen and gave «Упражнения не найдены»: every list offered every value, whatever the other two said.
- A person goes from the first filter to the third, so the lists depend on each other in that order: «Группа мышц» → «Оборудование» → «Тип движения». «Оборудование» offers only what the chosen group has; «Тип движения» only what the chosen group has on the chosen equipment. With «Грудные» and «Штанга» the third list is «Все» and «Жим».
- «Группа мышц» offers the groups that have exercises in the open list («База» or «Мои упражнения»). It is not narrowed by the two filters below it, so the first choice can always be changed.
- A change above keeps a choice below that still fits and puts the rest back to «Все»: «Грудные» → «ППБ» keeps «Штанга» and drops «Жим». The dropped value does not come back when the filter above is changed again.
- The three filters alone therefore never end in an empty list. The search field is not part of the link: a query can still find nothing, and «Сбросить фильтры» clears it as before.
- A value is never shown disabled; what does not fit is absent. The lists stay native drop-downs, nothing about their look changes.
- The same link works in the exercise picker of a program and a workout, which has the first two filters. Its «Оборудование» now also lists the specialised machines of the sheets («Кроссовер», «Блочный тренажёр»), as Training → Exercises does.
- `exerciseMovementFilterOptions` offers each movement type once: «Тяга», «Сведение» and «Отведение» stood twice in the list.
- Logic: `linkedExerciseFilters` in `src/lib/exerciseLibrary.js`. Check: `tests/linked-exercise-filters.mjs` (`test:ui-audit`), which walks every path through the three lists over the five sheets of the base.

## Technique animations of the chest exercises — December 2026 (#170)
- The chest exercises have the same generated animations as the legs (#116): one for every combination of the variation options, in the light and the dark theme. Same place on the exercise screen, same look, size and rules; nothing new in the interface.
- Files: `public/assets/exercise-animations/chest-<render row>-<option indexes>-<theme>.webp` (372 files: 186 variations of 59 exercises). The legs files keep their bare row numbers; every other sheet carries its prefix.
- An exercise finds its clips by its permanent catalogue number or UUID (`src/lib/exerciseAnimationBindings.js`), never by a sheet row; the chest numbers are 115–172 and 284.
- The catalogue changed after the clips were drawn, and a clip is never shown for a choice it does not depict:
  - «Работа руками» is now «Количество рук»: the same options, the same clips (`axisFor` in `src/lib/exerciseAnimations.js`).
  - Five push-up exercises got a second axis «Оборудование». The clip shows one of its two options (`fixed` in the binding: «Силовая рама», «Скамья», «Скамья», «Упоры», «Гимнастические кольца»); the other option («Тренажёр Смита», «Платформа», «Паралетсы», «Подвесные петли») shows the placeholder until it is drawn.
  - Six presses that moved out of the chest list (retired records without a catalogue number) were drawn but are not shipped; «Жим сидя в блочном тренажёре вперёд» is new and has no clip yet.
- Generator: one module per family of movements (`chest_press.py`, `chest_press_seated.py`, `chest_fly.py`, `chest_pushup.py`, `chest_dips.py`, shared equipment in `chest_kit.py`), wired in `catalog.py` as the sheet `chest`. Check: `tests/exercise-animations.mjs` (`test:ui-audit`).

## Technique animations of the back exercises — December 2026 (#175)
- The back exercises have the same generated animations as the legs (#116) and the chest (#170): one for every combination of the variation options, in the light and the dark theme. Same place on the exercise screen, same look, size and rules; nothing new in the interface.
- Files: `public/assets/exercise-animations/back-<render row>-<option indexes>-<theme>.webp` (228 files, about 39 MB: 114 variations of 56 exercises; 141 variations were drawn).
- An exercise finds its clips by its permanent catalogue number or UUID (`src/lib/exerciseAnimationBindings.js`); the back numbers are 285–340. The render row is the sheet row a clip was drawn from, not the current one: «Горизонтальная тяга в блочном тренажёре» (340) moved to the end of the sheet and keeps `back-29`.
- The catalogue changed after the clips were drawn, and a clip is never shown for a choice it does not depict:
  - Eight pull-ups got an axis with one option: «Отягощение — пояс с отягощением» (289–292) and «Поддержка — резиновая лента» (293–296). The clip shows that belt or that band (`fixed` in the binding).
  - Six exercises lost the options of a drawn axis (the sheet has no technique for them, and an axis without options is not shown): «Хват» and «Количество рук» of the lat pulldown (304), «Количество рук» of the three seated cable rows (309–311) and of the two Hammer rows (312, 313). Their technique names the one option they are done with, the overhand grip with both hands, and the binding keeps it (`pinned`): only that clip is shown, and none once the catalogue offers the axis again. The lat pulldown also lost «узкий». The 26 drawn variations of the removed options are not shipped.
  - «Обратная гиперэкстензия («лягушка»)» is retired (no catalogue number): drawn but not shipped. Two hyperextensions got «(акцент на поясницу)» in their names; their clips are the same.
- Generator: one module per family of movements (`back_pullup.py`, `back_pulldown.py`, `back_row.py`, `back_bent.py`, `back_pullover.py`, `back_shrug.py`, `back_hyper.py`, the shared crossover and Smith machine in `back_kit.py`; pieces of the chest modules are reused), wired in `catalog.py` as the sheet `back`. The back muscles (lats, teres major, rhomboids, trapezius, levator scapulae, spinal erectors, rear delts, biceps, forearms) are tinted by `back_masks` in `blender/battery.py`; the fixes of the owner's edit rounds there are opt-in pose keys, so the legs and the chest render as before. Check: `tests/exercise-animations.mjs` (`test:ui-audit`).

## «Как выполняю» in every exercise card — December 2026 (#173)
- The owner calls the grip, the stance and the bench angle the variation of an exercise. In a program it is planned in the editor («Как выполнять», #168). In a one-off workout there is no editor, so the card of the workout is the only place to choose it.
- Before, the «как выполняю» line stood only in cards of exercises with a measurement contract, and no exercise of the shared base has one. So a one-off workout had nowhere to choose the variation, and a program workout did not show what its program had planned.
- Now every exercise card of an active workout has the line, in a workout from a program or a one-off one, alone or in a superset: the same memo line and the same «Настройки выполнения» sheet as in #149, nothing new to look at. The fields follow the exercise as before (`src/lib/executionSettingFields.js`). The machine's line needed the contract until #233 (below). An exercise without a contract does not wait for the machines to load.
- What is chosen shows in the card at once and is written to the workout's own exercise row (`workout_session_exercises.configuration`, `updateExerciseConfiguration`), because a set has no place for it. Every field the sheet reports is kept, the ones set to «Не выбрано» as null, so the row is the whole choice. The card opens with it after a reload and on another phone. A failed write is reported in the footer («Не удалось сохранить настройки выполнения.»); the choice stays on the screen.
- The next workout opens the exercise with the settings of its last one, read from the cards of its completed workouts (`getPreviousWorkout`: the same three requests as the grey hints of #100, the latest 40 workouts). The cards are laid oldest first, each newer one over it: a card written in a workout names every field, a card planned by a program only its own, a card nobody touched is passed over. So the settings chosen once stay with the exercise until they are changed, and a field set to «Не выбрано» stays empty. Inherited settings are not written to the new card until the user changes them. Settings planned in a program still come before last time's (#168). Since #290 a one-off workout takes only the machine from those cards, and in a program a setting changed in a workout stands over the planned one: see «What a new workout remembers».
- Not done here: the report of a finished workout does not show the settings.
- The program editor picks the fields by the exercise's main group («Ноги»), as the workout does. It used the muscle shown in the card («ППБ», «Грудные»), which no list knows: a squat just added to a program offered a grip, and stance fields only after the program was reopened.
- Stand: «Добавить упражнение» in `?standalone=1&exercises=0` gives a card with the line; the writes pile up in `window.__configurationSaves`, `&settings=fail` makes them fail, `&lastsettings=1` gives every exercise a narrow reverse grip as last time's settings. Checks: `tests/workout-settings-any-exercise.mjs` (`test:ui-audit`), `tests/supersets-db.mjs` (`test:lifecycle`: the owner may write the row, another user may not).

## No «Ширина хвата» for dumbbells — December 2026 (#283)
- «Настройки выполнения» of «Жим гантелей сидя» offered «Ширина хвата», «Вид хвата» and «Угол скамьи». A dumbbell is held one in each hand, so the width of the grip does not apply; the owner asked to take it away.
- The field came from the list of the exercise's muscle group (`WITHOUT_MACHINE` in `src/lib/executionSettingFields.js`), used by cards without catalog axes: the base before the rebuild («retired», still in older programs and workouts) and a user's own exercises. That list did not look at what the exercise is done with.
- Now `settingFieldsFor` takes the exercise's `equipment` and `name`: with dumbbells (`doneWithDumbbells`: the equipment says «Гантели»; the name is asked only when no equipment is known) the list loses `grip_width_setting` and keeps the rest («Вид хвата», «Угол скамьи»). The same list serves the card line, the sheet and what is recorded with the sets, in a workout and in the program editor, so a width chosen before is no longer shown or carried into new workouts. The history keeps what was recorded.
- A leg curl moves the weight with the legs, a dumbbell between the feet or the roller of a machine, so it asks for no grip at all (`isLegCurl`: the name begins with «Сгибани… ног»). The ten such cards of the old base (two with a dumbbell, eight in a machine) are in the group «Ноги ЗПБ», which had only the grip, so they have no «как выполняю» line. Asked by the owner when she approved the list of the 63 old cards the change touches, and then for the machine ones.
- Cards of the rebuilt base take their settings from the sheet's axes; none of the dumbbell ones has a width axis, and the test holds that.
- Nothing new to look at: the sheet is the same, one field shorter. Check: `tests/dumbbell-grip-width.mjs` (`test:ui-audit`).

## Old cards offer only the settings that apply — December 2026 (#283)
- After the dumbbells the owner asked to look at the settings of every exercise. The base before the rebuild (524 cards, status `retired`, still in older programs and workouts) takes them from the list of its muscle group, so 274 cards offered a setting that does not apply: the grip for legs, abs and back extensions (the groups «Ноги ЗПБ», «Ноги ППБ», «Кор», «Пресс» and the like are unknown to the lists and got only the grip), the bench angle for exercises done standing or at a cable, the width of a grip for one arm, a rope or a kettlebell, the width of a stance for lunges, one leg and a leg moved aside.
- She was shown every card by name with its reason on 2026-12-22 and asked to take them all away. `src/lib/retiredSettingExclusions.js` lists the cards by id with the settings each loses; `settingFieldsFor` takes `exerciseId` and drops them from the group's list. 113 cards lose every setting and have no «как выполняю» line.
- The list is by id, not by a rule over names: it holds exactly the cards she saw, and a user's own exercise with a similar name keeps its list. A card of the rebuilt base is never in it: its settings are the axes of the sheet.
- Recorded workouts keep what was written in them; only what the card offers changes, in a workout and in the program editor.
- Check: `tests/retired-setting-exclusions.mjs` (`test:ui-audit`): every listed card is an old card of the live base, every dropped setting is one its list had, and the wiring of both screens.

## Six cards of the rebuilt base: axes that read wrong — December 2026 (#283)
- The same review found six cards of the rebuilt base with an axis of the sheet that reads wrong. One option only: «Оборудование» of «Сжатие кисти», «Хват» of «Разгибания запястий с гантелью одной рукой», «Постановка ног» of «Приседания на BOSU». A note of the source: «Инвентарь по источнику: штанга / гантели» of the wrist curls and extensions at the crossover. Positions the name does not start from: «Положение тела» of «Жим лэндмайна стоя в одну руку» (the knees come first).
- The owner's words, in order: take them out of «Настройки выполнения» (#309); take the switches off the information screen too; bind the animations to the exercises another way; and, on seeing that clips would become unreachable, **nothing may be lost: no variation and no animation**. The rule below is the one that holds all four.
- `src/lib/catalogAxesNotAsked.js` names each card (catalog key, and its id for a workout's row that carries no key) and what is done with its axis:
  - **One option is no switch** (`always`): the three one-option axes are not shown. The card is always done with that option, so the clip drawn for it stays bound to the exercise (`exerciseAnimationFile` treats it as pinned) and its technique is the text the card opens with, before any switch is tapped.
  - **A real choice under a wrong name keeps its switch under a true one** (`shownAs`): «Инвентарь по источнику: штанга / гантели» is shown as «Рукоять: прямая / одиночная», the words of the sheet's own technique for these options. Only the shown name changes (`title`); the labels stay the sheet's, and the clips and texts are matched by them.
  - **The card opens with what its name says** (`first`): «Жим лэндмайна стоя» opens with «стоя»; «на обоих коленях» and «на одном колене» stay one tap away with their clips and texts.
- «Настройки выполнения» still do not ask these six axes (`AXES_NOT_ASKED`, as agreed in #309), in a workout and in the program editor.
- The sheet and the database are not changed. If she corrects the sheet, the entry becomes dead and the test says so.
- Check: `tests/catalog-axes-not-asked.mjs` (`test:ui-audit`): every clip drawn for the six cards is shown by a choice of the screen, every option of the sheet is still a choice or always on, and every shown option has its own technique.

## «Настройки тренировки»: hiding the machine and «как выполняю» lines — December 2026 (#255)
- Some users want the machine settings and the variation in every card, others find them an overload. The owner chose a gear in the workout header (variant 1 of three: the gear, the «⋯» menu of each exercise, the main «Настройки»).
- The right place of the header of a **running** workout, empty before, holds a gear button of the same size and look as «Назад» (32px, 18px icon, `aria-label="Настройки тренировки"`). A plan, a result or a loading workout keeps the empty place.
- The gear opens a bottom sheet on the shared `.workout-modal-card`: «Для всех упражнений» / **«Настройки тренировки»**, the caption «Показывать в карточке упражнения» (12px), then two rows, each the whole row a switch (`role="switch"`): **«Тренажёр»** — «Название и настройки: сиденье, спинка», and **«Как выполняю»** — «Хват, постановка ног, угол скамьи» (titles 14px, hints 12px). The track is 44 × 26 px, `--ink` when on; theme tokens only, so the dark theme follows.
- A switch takes effect at once in every card, alone or in a superset; there is nothing to confirm. With both lines off the memo box is empty and takes no room (`.exercise-execution-settings:empty`), so the sets start right under the name.
- In a superset one line parts the members from «Круг 1»: 2px, `--ink` at 30%, darker than the 1px `--line` between rounds. The memo of the last member has no line of its own, because with it the two lines stood 12px apart and read as a double stripe (the owner asked for one clearer line). The memo line of an earlier member still parts it from the next one.
- Both lines are on until the user turns one off. The choice stays on this device (`localStorage`, `gym-workout-card-lines-v1`, `src/lib/workoutCardLines.js`), like «Авто» of the rest timer; a damaged or blocked record shows both lines.
- Hiding is only hiding. The machine and the grip of the last workout are still carried into this one and known to its card (`workout_session_exercises.configuration`), so «История», the grey hints and the next workout are as before. To change the machine, turn its line on again.
- Code: `src/components/WorkoutSettingsSheet.jsx`, `src/workout-settings-sheet.css`, the header in `src/components/workout-session/LoadedWorkout.jsx` and the two memos in `src/components/workout-session/ActiveWorkout.jsx`. Check: `tests/workout-card-lines.mjs` (`test:ui-audit`).

## Old-catalogue exercises show the clip of their new card — December 2026 (#189)
- Programs built before the base was rebuilt from the sheets still hold exercises of the previous catalogue (`exercise_catalog_v2`, now `status = 'retired'`), for example «Разгибание ног сидя в тренажёре». The clips are bound to the new cards only, so the «Информация» page of such an exercise in a workout showed «Видео пока нет».
- Now that page shows the clip of the new card that is the same movement: «Разгибание ног сидя в тренажёре» shows «Разгибания ног в блоке», both legs, feet parallel. The name, the tags and the technique text stay the old record's; programs and history keep pointing to the old record, nothing is rebound.
- The match is a hand-made map of all 109 exercises the old catalogue offered (`src/lib/retiredExerciseSuccessors.js`): 93 have a counterpart, given by its catalogue number and the options the old name describes; an option the name does not describe takes the card's first one, as the card itself opens. 16 have none (abs, burpees, farmer's walk) and keep the placeholder.
- 66 of the 93 show a clip today (legs, chest and back). The others (arms, shoulders) show it as soon as those clips are bound to their cards: the page asks for the new card's axes (`getExerciseDetails` → `animationSource`), so no further change is needed. If that request fails, the page stays as it was.
- Some matches are close rather than exact, because the new base has no card for the old equipment: «Приседания с гантелью у груди» → the kettlebell squat, «Подъёмы на носки сидя с гантелями» → the seated calf machine, «Ягодичный мост со штангой» → the bridge with the back on a bench, and «в тренажёре» without a type → the lever (Hammer) machine.
- Check: `tests/retired-exercise-animations.mjs` (`test:ui-audit`) — every old exercise matched or listed, every named option on the new card (labels of the live catalogue in `tests/fixtures/retired-successor-axes.json`), every clip shipped, and the wiring of the page.

## Exercises of the rebuilt base show the results of their old cards — December 2026 (#222, #225)
- An exercise added to a workout from the rebuilt base opened with «—» in every field and an empty «История», although the user had done it before: those workouts are recorded on the cards of the base before it (now `status = 'retired'`).
- `src/lib/exercisePredecessors.js` lists, for each card of the new base, the old cards that are the same movement with the same kind of load. It was matched by hand over all 533 retired shared cards: 390 of them count for 180 new cards. An old card that does not say which of two new ones it is stands under both («Жим Арнольда»: sitting and standing).
- The other 143 have no counterpart and keep their results to themselves: two exercises in one card, bands, abs, and names that do not tell the movement.
- The map is read in three places of `src/lib/workoutSessions.js`: the grey hints (`getPreviousWorkout`), «История» with its best set (`getExerciseHistorySummary`, so a record is also counted against the old results) and the past notes (`getPastExerciseNotes`). No request was added. Recorded workouts and programs keep pointing to the old cards: nothing is moved or rewritten.
- The machine and the «Как выполнять» settings are not taken from an old card: the new card has its own of both. The first completed workout on the new card then becomes the previous one.
- The old cards kept the weight of one dumbbell («кг/шт.»), the added weight and the help of a machine as separate measures. The new card has one weight field, and its hint gives the number as it was entered then. The table of «История» still tells the measures apart and does not mark growth between them.
- An old card opened from an old program still shows only its own results, as before.
- Statistics (`src/lib/statistics.js`): an old card and its new one are one line of «Силовые показатели», under the new name, once the new card has been done. An old card that stands under two new ones joins the first of them that was done.
- The sets of the old cards are counted in «Тоннаж», the averages, «Силовые показатели» and «Лучший подход» together with the rest. The weight is taken as it was recorded: one dumbbell is not doubled. Since #206 every kind of result can be a record (next section).
- «Результаты по типам нагрузки» at the bottom of Statistics → «Тренировки» lists only what is not counted above it: own weight, assistance, time.
- Check for the statistics: `tests/statistics-joined-exercises.mjs` (`test:core`).
- Check: `tests/exercise-predecessors.mjs` (`test:ui-audit`), with the names of the live catalogue in `tests/fixtures/exercise-predecessors-catalog.json`.

## One meaning of a set result — December 2026 (#206, #317)
- A set is two numbers, the columns `weight` and `reps`, and the exercise tells what they are. The readers took every pair for kilograms and repetitions, so the help of a gravitron went into the tonnage and the seconds of a hang were «повт.».
- Now every reader goes through `src/lib/setResult.js`. `readSet(set, exercise)` gives two numbers and what they are: the weight is `lifted`, `added` to the body (may be empty) or `assistance`; the amount is `reps`, `seconds` or `steps`. The rules are those of the captions over the fields (`setCaptions.js` asks the same module), so a number means what the field was called.

| Recorded | Shown | Tonnage | The cup |
| --- | --- | --- | --- |
| weight × reps | «60 кг × 10» | yes | bigger weight × (1 + reps / 30), as before |
| added weight × reps | «+10 кг × 8» | yes, the added kilograms | bigger addition, then more reps |
| own weight | «12 повт.» | no | more reps |
| help × reps | «помощь 20 кг × 8» | no | less help, then more reps |
| seconds | «45 сек», «+10 кг × 45 сек» | no | longer, then the heavier weight |
| weight × steps | «10 кг × 24 шага» | yes | heavier, then more steps |

- The same words stand in the result of a workout, the shared text, «Лучший подход» and «Результаты по типам нагрузки»; «/ снаряд» stays where the record says so. The table of «История» has short cells («−20» over «× 8», «45» over «сек») and names the numbers in its caption.
- Every kind gets the cup, compared only with its own kind. The first result of a kind is a record. The result list shows the best set by that rule; before, it was the last one for everything but weight × reps. Help that was not written down is not ranked: it is not known to be none.
- Only completed working sets count anywhere. «Силовые показатели» are of weight × reps alone.
- Past workouts are counted anew by themselves: no total is stored.
- An old card without a contract and equipment does not say what it measures. In «История», the cup and «Силовые показатели» it is read as its new card (they were matched by the same kind of load); the tonnage of its own workouts still takes it for weight × reps, the same on every screen.
- Cardio and distance are outside the two numbers: no exercise that can be added records them.
- «Результаты по типам нагрузки» lists what the totals leave out, compared by its kind within the exercise.
- Without a contract the weight is `added` when the equipment is the body or what it hangs or leans on: «Свой вес», «Турник», «Перекладина», «Брусья», «Упоры», «Подвесные петли», «Гимнастические кольца», «Кольца», «Стена»; «Гравитрон» is help. Only the first name of the equipment tells («Турник / пояс с весом» is «Турник»), so pull-ups with a belt read «+10 кг × 8» under «доп. кг».
- Check: `tests/set-result.mjs` (`test:core`).

## One format of a set — December 2026 (#206)
- The cards of the old base kept their sets in another format (`performed_sets.result_v2`) with a row of their own: ✓ was the only way to save it, and a row without ✓ stopped the end of a workout. Now there is one row, `src/components/workout-session/SetRow.jsx`, and one writer, `updatePerformedSet`, for every exercise. The build flag `VITE_EXERCISE_RESULTS_V2` is gone.
- A set is saved at once, as it is typed; ✓ marks it done and starts the rest (the owner's decision). ✓ needs only the amount: a weight may stay empty.
- The captions follow the exercise, by its measurement contract first, then by its equipment (`setCaptions.js`). The editor of a finished workout names its fields by the same rules in full: «Помощь, кг», «Доп. вес, кг», «Вес, кг/шт.»; «Повторы», «Секунды», «Шаги».
- The machine and «как выполняю» are kept on the card of the workout, never on a set.
- The recorded sets of the former format were carried into the two columns by `supabase/migrations/20261224140000_one_set_format.sql`; `result_v2` stays as an archive that the app neither reads nor writes. A phone with the former version of the app still writes it, and the database copies its numbers into the columns.
- What has no two numbers (cardio, a carry by distance or time, a number out of range) stays only in the archive: the set is done and its fields are empty.
- Checks: `tests/one-set-format-db.mjs`, `tests/set-saving.mjs` (`test:catalog-db`); the paths Т6 and Т21 of the tester.

## Adding a superset to an active workout — December 2026 (#248)
- Under the last exercise card of every active workout **«Добавить суперсет»** stands under «Добавить упражнение»: the same button (`.workout-add-exercise`, 38px, plus icon), 8px below it. Adding an exercise is unchanged.
- It opens the bottom sheet of «Добавить упражнение» («Текущая тренировка» / «Добавить суперсет») with the library in its ticking mode and the hint «Выберите два или больше упражнений в том порядке, в каком их делать.» (12px). **«Дальше · N»** stays at the bottom of the sheet while the list scrolls (38px, `--ink` on `--surface`); under two ticks it reads «Выберите 2 упражнения» and is disabled.
- «Дальше» opens **«Новый суперсет»** over the library, in the scope sheet of «Куда добавить упражнение?»: the exercises numbered in the order they were ticked (14px, long names wrap), then «Кругов» with − and + (1–20) and «Отдых после круга» with the list of the program's superset screen. It starts with 3 rounds and 1 мин 30 с, as a superset of a program does.
- In a workout made from a program the sheet ends with **«Только в эту тренировку»**, **«Во всю программу»** and «Назад»; any other workout has one **«Добавить суперсет»** and «Назад». There is no explanatory paragraph under the answers: the owner asked to remove it. The buttons of this sheet and of «Куда добавить упражнение?» are the app's 38px buttons with a 12px corner and 14px text (`control-sizes.css`); the 48px ones of the shared scope sheet were too big for the owner. «Назад» and the scrim return to the library with its ticks, so the order or the set of exercises can be changed.
- The superset goes to the end of the workout as one card of #168, every member with an empty working set per round, and the screen scrolls to the whole card. «Во всю программу» also appends it to the program workout and to every such workout that has not started yet, as for one exercise (#61).
- A failure goes back to the library («Не удалось добавить суперсет.») with the ticks kept.
- Dark theme: a ticked row of the library inside a workout sheet takes `--surface-2` and its tick `--surface`; the info button and the section counters take the mix the program builder uses. Before, the row stayed on the light `--accent-soft` under near-white text.
- Data: `add_session_superset(p_session_id, p_exercise_ids, p_rounds, p_rest_seconds, p_scope)` in `supabase/migrations/20261218120000_add_session_superset.sql`; it returns the ids of the new session exercises.
- Code: `src/components/WorkoutExerciseAdder.jsx`, `addSessionSuperset` in `src/lib/workoutSessions.js`, styles in `src/workout-exercise-adder.css`. Checks: `tests/workout-add-superset.mjs` (`test:ui-audit`), `tests/session-superset-add-db.mjs` (`test:lifecycle`). Stand: `tests/ui/README.md`, «Добавить суперсет».

## «Что-то пошло не так» and error reports — December 2026 (#213)
- An error while a screen rendered left a white screen, and the developer learned of it from a screenshot. Now `AppErrorBoundary` (`src/components/AppErrorBoundary.jsx`) shows a message instead: a 32px outlined mark in `--muted`, **«Что-то пошло не так»** (20px), «Сообщение об ошибке уйдёт разработчику само. Перезагрузите приложение, чтобы продолжить.» (14px, `--muted`, 300px wide at most) and **«Перезагрузить»** — the app's 38px button with a 12px corner, `--ink` on `--bg`, so it turns over on the dark theme by itself. Styles: `src/app-error.css`, tokens only.
- Two boundaries. One around a screen (`App.jsx`): the bottom navigation of a root tab stays, and opening another screen shows it instead of the message. One around the whole app (`main.jsx`) for everything else, the sign-in screen included.
- `src/lib/errorReports.js` sends a report for a render error, a script error and an unhandled promise rejection. A report holds the text and the stack of the error, the component stack, the name of the screen, the build (the commit of the deploy), the user agent, the window size, whether the app is opened from the Home Screen, the language and whether the phone was online.
- **No personal data**: no account, no page address. Before leaving the phone the text loses e-mails, sign-in tokens, ids, long keys, phone numbers and the query and fragment of every address; `details` of a database error is not sent, because it can quote a row.
- Not reported: a lost connection («Failed to fetch», «Load failed»), a cross-origin «Script error.», «ResizeObserver loop», and anything on a local build. The same error is told once per start, ten reports per start at most.
- Without a connection the report waits on the phone (`localStorage`, `gym:error-reports`: ten at most, a week at most) and goes at the next start or when the phone is online again.
- Data: table `client_error_reports`, written only through `report_client_error(p_report jsonb)` (`supabase/migrations/20261218150000_client_error_reports.sql`), also before sign-in. Nobody but the service role reads it: look in the Supabase dashboard. The function cuts every field, takes 300 reports an hour from everybody together and drops reports older than 90 days.
- **Failures that do not break a screen** are reported too (second part). A request the server refused, caught where every request returns (`reportingFetch` in `src/lib/supabase.js`): «POST /rest/v1/rpc/start_workout → 400 P0001: Future workout cannot be started» — the method, the path without its query, the status, the code and the text of the answer; a storage path is cut after its bucket, `details` is never sent, the answer reaches the app untouched. And what the app wrote with `console.error` about a failure it handled itself («Unable to load home calendar: …»).
- Not reported among them: everything of `/auth` and status 401 (a wrong password, an expired session), 406 («no such row» of a single-row read), 416 (a page past the end of a list), the report of an error itself, and a `console.error` about a refusal of the server, which the request has already told.
- The kind of a report is its `source`: `render`, `error`, `unhandledrejection`, `request`, `console` (`supabase/migrations/20261218170000_client_error_reports_sources.sql`).
- Checks: `tests/error-reports.mjs` (`test:ui-audit`), `tests/client-error-reports-db.mjs` (`test:core`).

## The tester: main scenarios in a browser before a deploy — December 2026 (#213)
- `tests/smoke/run.mjs` (`pnpm run test:smoke`) drives a headless Chrome or Edge through the DevTools protocol over Node's own WebSocket: no dependency, no window, no sound, below-normal priority. It starts the three stands of `tests/ui` itself and opens each scenario on a 375 × 667 phone with its own storage.
- A scenario fails when a person would see something broken: a white screen, «Что-то пошло не так», a control that is missing, disabled or covered by another element (the tap goes to the middle of the control and must land on it), an uncaught error, a `console.error`, a file of the app that did not load. A failed scenario is tried once more; only the second failure counts.
- 19 scenarios (and the journeys of the next section): the whole app on an empty account (five tabs, home and calendar, the drawer and its five screens, account and settings, the upper tabs of «Тренировки», Statistics, the calorie calculator, SportPit), an active workout (start → set → rest → finish → result, «Отметить выполненной», exercise information, history, actions, execution settings, adding a set, an exercise and a superset, pause, one-off, empty and long workouts, the new result format, machines, a failed save) and programs (lists, exercises, the builder).
- The whole app runs on a new stand, `tests/ui/app.html`: the real `src/main.jsx` over a stub of Supabase that signs a test user in and answers every request with nothing.
- The deploy workflow runs the tester before the build; a failure stops the deploy and keeps the screenshots as the artifact `tester-screenshots`.
- **Side by side**: `--jobs N` (`--jobs auto`: by the processors of the machine, four at most) deals the scenarios out into parts and walks them at once. A part is the same file started anew with its own browser, stands and server, so the parts never meet; it works with `--changed`, `--only` and `--map`, and the workflow uses it. All 87 scenarios take about nine minutes four at a time on a laptop.
- **Only what the change concerns is walked** (the owner's rule: not every scenario after every change). `node tests/smoke/run.mjs --changed <base>` compares the working files with `base` and picks scenarios by the map `tests/smoke/relevance.json` (`tests/smoke/relevance.mjs`):
  - a file of the app → the scenarios in which something of that file ran (the browser's own record of executed functions); a file where nothing runs (data, the sounds replaced on a stand) → those who run its importers;
  - a style sheet → the scenarios on whose screens a selector of the changed rules could match (every class it names was there); a variable of the whole app or a rule for a tag → all;
  - a migration, a schema file, an exercise sheet → the journeys whose requests reached a table or a function named there, with what those functions call and the triggers of those tables;
  - the tester's engine, the stands, `package.json`, the build → all; the tester's own server → every journey; a new or rewritten scenario → itself; documentation, source-contract tests, edge functions → none.
  - `node tests/smoke/run.mjs --map` walks the new and the rewritten scenarios and rewrites the map (`--map --all`: every one). The map is committed; `tests/smoke-relevance.mjs` (`test:core`) fails when a scenario differs from its mark in the map.
  - The workflow passes the commit before the change (`HEAD^1` of a pull request's merge commit, `github.event.before` of a push; `fetch-depth: 2`). A run started by hand, or a base git does not have, walks everything. `pnpm run test:smoke` still walks everything.
- It does not see real data, the network, an iPhone or Safari, sound or notifications: the phone check stays.
- Checks: `tests/smoke-tester.mjs` (`test:ui-audit`) keeps the wiring. Stand and usage: `tests/ui/README.md`, «Тестировщик».

## The tester walks the paths of a real person — December 2026 (#213)
- A scenario asks «does this screen answer?». A **journey** (`tests/smoke/journeys/`, one file a section of the list; `common.mjs` there is what they share) asks «can a person get the thing done?»: it starts from a new account, does the whole task with taps and typing only, and ends when the result is where the person will look for it — on the other screens, after the app is opened again, and in the database.
- [`docs/user-journeys.md`](user-journeys.md) is the list of everything a person can set out to do (122 paths in nine sections). `[x]` marks a path a journey walks; the journey carries the number of its path (`journey('П12', …)`).
- The first journey is П12: registration → «Тренировки» → «Создать» → the three steps of the constructor (name, description, cover photo with its framing sheet, tag, five lists; a workout of two exercises with sets and «Как выполнять»; a workout with a superset; rest days, two cycles, the start today) → «Сохранить и присоединиться» → the program in «Мои программы» with its cover, its own screen with everything entered, the rows of the database, the dots of the home calendar and today's workout, a reload, «Начать» and the started workout with the planned sets.
- The journeys run on the stand `journeys`: the real `src/main.jsx` over **the tester's own server**. `tests/smoke/database.mjs` builds a PostgreSQL (PGlite) from the snapshot of the live schema, the files of `supabase/schema`, every migration and the five sheets of exercises; `tests/smoke/backend.mjs` answers the requests of the app the way Supabase does — tables, server functions, sign-up and sign-in, files — each under the role and the access rules of who asks. `tests/ui/journeys-supabase.js` stands in for `src/lib/supabase.js`. Nothing goes to the real server; a walk has its own new person.
- A refusal of the server that the journey did not expect fails it, whatever the screen shows (`server.expectRefusal(/…/)` names an intended one).
- The copy is kept the twin of the real database: `tests/journeys-server-copy.mjs` (`test:core`) compares its tables, functions, triggers and access rules with `tests/fixtures/live-schema-fingerprint-20261218.json`, the answers of the real one to `FINGERPRINT_QUERIES`. After a migration goes live, take the answers again and store a new snapshot. What no file of the repository creates and the real database has is added in `LIVE_ONLY` of `database.mjs` (found so far: `exercises.variation_axes`, `exercises.catalog_number`).
- New actions of the tester for a journey: `page.pick` (a date, the way the phone's picker sets it), `page.attach` (a photo from the phone), `page.reload`; a title that lets the tap through to its card counts as reachable. `--shots` leaves a picture of every step in `.smoke-artifacts/steps`; `tests/smoke/explore.mjs` prints what is on a stand's screen after some actions.
- Not covered by a journey: a payment, a letter, a push notification, Telegram — the walk stops at the door of the outside service.
- Checks: `tests/smoke-tester.mjs` (list ↔ journeys, the stand, the runner), `tests/journeys-server-copy.mjs`.

## The main path in a real browser — December 2026 (#214)
- The issue asked for browser checks (Playwright) of sign-in → workout → set → result at phone width, in CI, without the live database. The tester of #213 already is that browser, that CI step and that server, with no dependency; a second engine would walk the same screens twice. So the main path is a **journey** of the tester, not a Playwright suite.
- One walk, eight paths of [`docs/user-journeys.md`](user-journeys.md): a journey may now name several paths, `journey(['А6', 'А2', …], …)`, in the order it walks them; `path` stays the first, `paths` holds all, a tick in the list = a path named by some journey.
- The walk: a new person with a program of two workouts («Ноги» today, two sets) → **А6** sign-out from «Личный кабинет», the sign-in screen also after a reload → **А2** a wrong password is answered «Неверный email или пароль.», the right one opens «Главная» and survives a reload → **Т1** «Начать» → «К тренировке» → «Начать», «Тренировка идёт», the time runs → **Т5** weight and repetitions of both sets, each ticked, the rest starts → **Т2** a reload, «Активная тренировка» → «Продолжить», the fields and the ticks are as entered → **Т23** «Завершить», the session, its day and the program in the database → **Т24** the result: date, time, 565 кг, the best set with a cup, the text handed to «Поделиться» → «Готово», «Выполнена» with the tonnage on «Главная», also after a reload → **Г3** «Результат» opens the same result → the next workout of the same exercise is done today: «История упражнения» and the grey hint of the weight field hold today's sets → that workout is the last of the program: «Завершить» → «Готово», both workouts of the day stay «Выполнена» on «Главная» with the dot in the calendar, also after a reload, and «Результат» opens the result of the last one (#299).
- `navigator.share` is replaced for the tap on «Поделиться» to read the text a phone's share window would get; the window itself is the phone's.
- The program has two workouts so that the second is done with the first in the history; since #299 the walk also finishes it, which completes the program (see «A done workout keeps its day when its program ends»).
- Known gap of the stand, for the Statistics journeys (#269): the tables of `supabase/schema/statistics-cross-device-sync.sql` get no grants on the tester's server (the real project gives them by its default privileges), so «Статистика» logs «permission denied» there. Not part of this path.
- Checks: `tests/smoke-tester.mjs` (the main path is there, its order, what it verifies, the phone width).

## Error reports become tasks once a day — December 2026 (#213)
- The Edge Function `error-reports-digest` reads the rows of `client_error_reports` nobody has read yet (`digested_at is null`) and writes to GitHub Issues of `ap-creators/gym-app`, next to the tasks of the Telegram bot. pg_cron calls it every day at 08:00 UTC (11:00 in Moscow, the hour the owner chose).
- **One task per error.** Reports are one error when their kind (`source`) and text are the same once numbers and cleaned values are set aside. The task says, in Russian and in the layout of the bot's tasks: what happened, how many times and when, on which screens, builds and devices, the text of the error, the place in the code, what is required, and the priority in its usual line (P1 for a crash and for a 5xx of the server, P2 for a refusal the app handled).
- What already exists decides: no task → a new one; an open task → one comment «Ошибка повторилась» with the new count; closed as **«не планируется»** → silence for good (the way to mute what is not an error); closed as done → a new task that names the old one, but only for a report made three days after the closing or later, because phones that have not updated yet keep telling a fixed error.
- At most ten new tasks a run; the other groups wait for the next day. A group that could not be written stays unread and is tried again.
- No new secret: the call carries the cron token of the push dispatch (`gym_push_cron_token` in the Vault, checked by `gym_verify_push_cron_token`), the function uses `GITHUB_ISSUES_TOKEN` of the Telegram bot. It is deployed without JWT verification, as `send-workout-reminders` is.
- Code: `supabase/functions/error-reports-digest/` — `digest.js` is the reasoning without any network, `index.ts` reads and writes. Schedule and the `digested_at` column: `supabase/migrations/20261218190000_error_reports_digest.sql`. Check: `tests/error-reports-digest.mjs` (`test:core`).

## A program card opens from any point, the tag strip included — December 2026 (#272)
- Every list of programs («Мои программы» → «Активные» and «Мои», «Пройденные», «Каталог») draws its cards with `ProgramListCard`. A tap anywhere on the card opens the program: the cover, the title, the empty space, the difficulty row **and the strip of tags** (training place, directions).
- The tag strip lies above the card's full-size button so that it can scroll sideways on its own (`pointer-events: auto`, `touch-action: pan-x`). It therefore opens the program itself: a press that ends where it began (within 10 px, `TAP_SLOP_PX`) and did not scroll the strip is a tap and opens the program; a finger that slid the strip sideways only scrolls it. The reasoning is `src/lib/tapOrSwipe.js`.
- The card's button stays the one control for a keyboard and a screen reader; the strip keeps `role="region"` and its focus for scrolling with the arrows.
- Checks: `tests/program-card-tag-tap.mjs` (`test:ui-audit`); the tester's path П12 slides the strip (the program stays closed) and then opens the program by a tap on the tag of the training place.

## A done workout keeps its day when its program ends — December 2026 (#299)
- Before #299 the «Тренировка» card of a day and the dots of the calendar on «Главная» read only the workouts of programs that were going (`user_programs.status = 'active'`). The last workout of a program completes the program, so right after «Вы сделали это!» → «Готово» its day read «Нет тренировки», without a dot and without «Результат»; every earlier workout of that program left the calendar with it. A program of one workout vanished after its only workout. The data was whole: the program stood in «Пройденные», the sets in the database.
- The rule is one function, `programWorkoutOnHome` in `src/lib/homeWorkoutCarousel.js`: a workout that was **done** stays in its day whatever became of its program (completed by its last workout, completed early, paused); a workout **still to do or skipped** is shown only while its program is going, as before. Both readings of `HomeScreen.jsx` (the day, the calendar) ask for every program and pass the rows through it. Do not put `.eq('user_programs.status', 'active')` back into them.
- Nothing else changes: the card is the usual «Выполнена» with the time, the tonnage and «Результат»; with several workouts on the day it is a page of the carousel (#142). «Пропущенная тренировка» is still offered only from a going program.
- Checks: `tests/home-workout-carousel.mjs` and `tests/home-calendar-missed.mjs` (the rule and the two readings); the tester's main path finishes the last workout of its program and finds both workouts of the day on «Главная», also after a reload (`tests/smoke/journeys.mjs`, `tests/smoke-tester.mjs`).

## Classic exercises: a star and the «Классика» button — December 2026 (#275)
- A category holds many exercises, from a barbell bench press to narrow specialised ones. The well-known basics are now marked: a small star after the name of the exercise, in Training → Exercises and in the exercise picker of a program or a workout.
- The list (64 of 344) was agreed with the owner by name, grouped by the main muscle. It is kept in `CLASSIC_EXERCISE_ROWS` of `src/lib/exerciseLibrary.js` by the stable `canonical_key` of the five rebuilt sheets, so a renamed exercise keeps its star and no migration is needed. A person's own exercise is never classic.
- The star: 13px, `--classic-star` (amber, lighter on the dark theme), kept on the line of the last word of the name by a no-break space. It is read aloud as «Классическое упражнение». The two-line clamp of a row name would cut the star off together with the third line (one name at 375px in Training → Exercises, two in the picker, nineteen in the picker at 320px), so the name of a classic exercise is shown whole.
- «Классика» is a button with a word: 38px, corner 12, 12px text, the star before the word. On, it is filled with `--ink`. The owner chose the button in sight over a switch inside the filter panel.
- Training → Exercises: the button stands beside the «Фильтры» icon, «Создать» stays at the right edge. The picker: its own line under the two filters, so their values keep their width on a 375px phone.
- The button works with the other filters and stands above the linked three (#254): with it on, «Группа мышц», «Оборудование» and «Тип движения» offer only what the classic exercises have, and a choice they do not have goes back to «Все». No way through the filters ends in an empty list.
- «Сбросить фильтры» of the count line turns the button off together with the search and the lists; «Сбросить фильтры» inside the panel clears only its three lists. The «Фильтры» icon is marked by its own lists only.
- A list without classic exercises has no button: «Мои упражнения» and the stands with fixtures.
- Code: `src/components/ClassicExerciseMark.jsx`, `src/classic-exercises.css`. Checks: `tests/classic-exercises.mjs` (`test:ui-audit`) and the journey «У8» of the tester.

## Small view fixes — December 2026 (#276, #277, #284, #288, #291)

- **The plan of a workout that has not started (#276).** The number of an exercise is a 24px mark with an 8px corner (it was a 34px tile); the column of the card is 24px, the gap to the name stays 12px.
- **«К тренировке» (#277).** «Начать» and «Отметить выполненной» are two 38px buttons with a word each; the captions under them are gone.
- **The exercise picker (#284).** «Недавние упражнения» and «Мои упражнения» start folded, «Все упражнения» open, in a program and in a workout alike. A heading says whether its section is open (`aria-expanded`). Search and filters still reach every section: the counters beside the headings follow them.
- **A set being typed in (#288).** Nothing appears under the row. Since #206 a row never stops anything, so «Отменить» is gone.
- **«Пропустить» (#291).** «Только один раз» and «До конца программы» are two one-line choices as high as a button (38px, 12px corner, the word in the middle), with no line under them. «До конца программы» drops every remaining workout of the skipped name at once: the list of names to tick is gone, and so is the warning about the last workout.

## Подтверждение завершения и исправление результата

- Ручное завершение активной или поставленной на паузу тренировки открывает лист «Завершить?» с кнопками «Отмена» и «Завершить тренировку». Отмена не меняет сессию и не останавливает таймер; предупреждение о несохранённых подходах остаётся.
- «Изменить дату и веса» позволяет добавить упражнение и суперсет из той же базы, настроить число кругов и сохранить результаты вместе с прежними правками. Новые записи до сохранения — черновики только этой сессии, не программы.
- В течение часа после фактического завершения доступно «Возобновить тренировку». Сервер проверяет срок и отсутствие другой активной сессии; время между завершением и возобновлением не прибавляется.

## What a new workout remembers: the machine always, the settings in a program — December 2026 (#290)
- The owner's rule: if an exercise had a machine and settings in the last workout, a new workout of a **program** opens with the same ones by itself. In **one-off** workouts only the machine is remembered.
- Before, every workout took both from the last workout with the exercise, whatever it was: a grip chosen once in a one-off workout came back in every later workout, and a grip of a one-off workout changed the cards of a program. And a setting the program planned («Как выполнять») always won, so a grip changed in a workout of the program was forgotten by the next one.
- **The machine** is that of the last workout with the exercise, in any workout, «Без тренажёра» included. Nothing changed here.
- **A one-off workout** opens every exercise with an empty «как выполняю» line. What is chosen in it is kept in it (after a reload, on another phone), and is not carried anywhere.
- **A workout of a program** takes the settings only from the earlier workouts of the same program. The same workout of it (by its name: «День А») has the last word, so the same exercise can be done with a wide grip in «День А» and a narrow one in «День Б». Until that workout has been done once, the other workouts of the program serve. Workouts of other programs and one-off workouts do not count. A program started again is the same program.
- **A planned setting** follows the program only until it is changed in a workout: then the next workouts open as the last one was done. When the program is edited and plans something else for that field, the new plan comes first again. A card nobody touched is the copy of its plan and tells nothing about the user, so it is passed over; this is how a card is known to be chosen in a workout: its settings differ from what the program planned for it (`scheduled_workout_exercises.configuration` of the workout it was done in).
- Nothing new to look at: the same two memo lines and the same sheets. Remembered settings are still not written to the new card until the user changes them. No migration: the cards, their plans and the programs of the workouts are read from what is already stored.
- Code: the rule is `src/lib/executionMemory.js` (`rememberedExecution`, `startingSettings`), pure and without requests. `getPreviousWorkout` brings the cards of each exercise, oldest first, each `{ configuration, plan, sameProgram, sameWorkout }`, and the plans of the cards of the open workout. A workout of a program asks for its program beside the first request and reads the plans and the programs inside the same three requests; a one-off workout asks exactly as before. If the program cannot be read, the cards open as planned and the machine is still found.
- Checks: `tests/execution-memory.mjs` (`test:ui-audit`), the path Т15–Т16 and the one-off path of `tests/smoke/journeys/workout-tools.mjs`. Stand: `&lastsettings=1`, with and without `&standalone=1` (`tests/ui/README.md`).

## Statistics: one screen, an exchange without polling — December 2026 (#205, #211, #323, #324)
- «Статистика» is one component, `src/components/StatisticsScreen.jsx`; its four views, the period filter and the cards are parts in `src/components/statistics/`, the formats, periods and option lists are in `src/lib/statisticsFormat.js`, `statisticsPeriods.js`, `statisticsOptions.js`. The wrapper `StatisticsScreenCloud` and the numbered `StatisticsScreenV3` are gone. The stylesheets load in the same order as before.
- Measurements, progress photos and hearts are exchanged with the server by `src/lib/statisticsCloudSync.js` **without any timer**. A change made on this phone is sent at once. What other devices saved is read when the screen opens, when the person comes back to the app (`visibilitychange`, `focus`, `pageshow`), when the network returns (`online`) and on a pull down; several of these events at once make one read. A change in another tab of the same browser arrives by the `storage` event. A second phone that lies open and untouched shows the new data after its person returns to it or pulls the screen down.
- Only what changed is sent, record by record: a measurement by its id, a photo by its day and angle, a heart by its figure. So a phone never deletes on the server what it merely has not read yet, and two phones do not overwrite each other's lists.
- What the server has not confirmed is noted on the phone (`gym-statistics-unsent-v1`). It survives a closed app and a lost network and is sent on the next exchange; a read of the server is laid under these changes, never over them. Another person signing in on the phone clears the lists and the note.
- A phone that only ran the earlier version sends once what only it keeps (as that version did on every opening); after that a record missing on the server is a deleted record.
- A remote change no longer rebuilds the screen: the open tab, the period and a half-typed measurement stay. A pull down reads the workouts again and runs the exchange (`refreshKey`).
- Checks: `tests/statistics-cloud-sync.mjs` (`test:core`; two phones against an in-memory server), the paths С13, С14 + С9 and М20 of the tester.

## Statistics: month arrows, the tonnage chart, the photo limit, unloaded workouts — December 2026 (#325, #326, #327)
- **One press of ‹ or › moves the period by exactly one month or year on any day.** The day the period is counted from is kept when the new month has it and becomes its last day when it does not (31 December ‹ is 30 November, not 1 December). Code: `shiftPeriod` in `src/lib/statisticsPeriods.js`.
- **«Тоннаж по тренировкам» is a bar a workout, each over its own date.** The bars and the dates share one grid of as many columns as there are workouts (`--statistics-volume-columns`, up to eight), so they fill the width together; the dates stand inside the chart's grid, under the plot. A bar and its grey track are at most 44px wide and centred in their column. Up to six dates stand side by side; with seven or eight bars every second bar is dated, counted from the last workout, which always has its date. A tap on any bar still shows its full date.
- **The scale starts at zero** and ends at a round number at or above the heaviest workout, with two to five evenly spaced round marks, so a bar is as tall as its tonnage. The marks are numbers without «кг»: the unit stands once, in «Тоннаж, кг» over the scale. Code: `volumeScale`, `barHasDate` in `src/lib/statisticsVolumeChart.js`; styles in `src/statistics-interactive-chart.css`. The line charts of «Замеры» keep their own scale: a body weight is not drawn from zero.
- **Progress photos: at most 30 (`PHOTO_LIMIT`); at the limit the person is offered to replace the oldest one** (owner's decision, December 2026). With 30 kept, «Добавить» of an empty angle opens, under the three angles and before a file is chosen, «Можно хранить не больше 30 фото. Заменить самое старое — «Анфас» от 27 авг. 2026 г.?» with «Заменить старое» and «Отмена» (two 38px buttons side by side, 12px). «Заменить старое» opens the choice of a file, and the chosen photo takes the place of the named one; «Отмена» changes nothing. The oldest photo is that of the earliest day other than the day being filled, of the same angle when that day has it (`oldestPhoto` in `src/lib/statisticsOptions.js`). No photo is ever dropped without this answer. «Заменить» on a day and angle that has its photo takes no new place and asks nothing. The offer goes away when a photo is deleted or another day is chosen.
- **The card «Три одинаковых ракурса» is readable in both themes.** It is drawn in `--ink` with text in `--surface`, so in the dark theme it is light; its quiet tones, lines and fills are shades of `--surface` (`color-mix`), never white, the red of «Удалить» and of the error is `#ffb6b6` on the dark card and `#b42318` on the light one, and the date field follows the scheme of the card. Styles: `src/statistics-photo-uploader.css`, loaded after the other sheets of the screen.
- **Workouts that did not load are never shown as zeros.** While the workouts load, or when they did not load, «Избранное» draws no card that is counted from them: one card says «Собираем статистику…» or «Не удалось загрузить статистику» with «Повторить» (`LoadErrorCard`, the same card as on «Тренировки»). The measurements chosen for «Избранное» are kept on the phone and stay on the screen.
- Checks: `tests/statistics-period-chart-photos.mjs` (`test:core`), the paths С2, С4, С6 and С10 of the tester.

## Starting a workout while another one runs — December 2026 (#211)
- A person has one running workout at most (on pause counts too), so the server refuses «Начать» of a second one. The refusal is a choice, the owner's rule: go to the running workout, or finish it and start this one.
- The running workout was begun, so it is never «Пропущена». With a set marked ✓ it is finished the ordinary way, with its result, tonnage and records (a pause is not counted). Without one it goes back to the plan as if never begun, the rule of #293. A one-off workout has no plan to go back to: empty or not, it is finished, as its own «Завершить» does.
- The bottom sheet «Уже идёт другая тренировка» is that of «Поставить тренировку на паузу?» (`workout-interrupt-confirm`): one line, then «Перейти к текущей тренировке» (primary) and «Завершить её и начать эту». No captions under the buttons. The line:
  - with a ✓ set: «Она завершится с тем, что уже записано.»;
  - without: «В ней нет отмеченных подходов, она вернётся в план.»;
  - an empty one-off workout: «В ней нет отмеченных подходов, она сохранится как выполненная.»;
  - the count could not be read: «Она завершится с тем, что уже записано. Без отмеченных подходов вернётся в план.» (a one-off workout: the first sentence only).
- It opens on both looks at a plan: the first one and the one after «Перенести на сегодня». «×» leaves the text of the refusal under the plan; the next «Начать» asks again.
- While it works the buttons are off and the pressed one says «Завершаем…». A failure is told in the sheet, which stays. If the workout was finished and the start failed, the sheet closes and the start's own error stands in its usual place. If the other workout ended meanwhile, this one simply starts.
- Refused without this sheet, as before: «Отметить выполненной», a one-off workout from «Главная», resuming a finished workout.
- Code: `finishOrReturnToPlan` and `findActiveSession` in `src/lib/workoutSessions.js` (the first is shared with «Сделать сегодня», `useWorkoutOrder.js`); `useWorkoutStart.js` and `AnotherWorkoutChoice.jsx` in `src/components/workout-session/`. Checks: `tests/another-workout-choice.mjs` (`test:workout-ui`), `tests/workout-session-resilience.mjs` (`test:lifecycle`), the tester's scenario «идёт другая тренировка» and path Т29. Stand: `&planned=1&busy=1`, with `&ahead=1` for the plan after a move (`tests/ui/README.md`).

## Replacing an exercise: stand-ins first, «Вернуть» one step back — December 2026 (#202, #279, #281)
- «Заменить упражнение» of a running workout used to open the whole base by the alphabet, so the stand-in for a leg press had to be searched for, and nothing remembered what had been replaced. The owner agreed the logic and the look before the work: two tabs, the same movement first, what the person has done raised, the workout only.
- The sheet opens on the tab **«Подходящие»**: a plain list, no search, no filters, no «Создать своё упражнение». The second tab **«Все упражнения»** is the picker as it was. The tabs are the text switch of «База / Мои упражнения»: 14px, 32px high, a 2px underline 3px from the edges. When nothing suits (an own exercise of an unknown muscle) there are no tabs and the whole base is shown.
- Under the heading stands the name of the exercise being replaced (12px, two lines at most) in place of «Текущая тренировка».
- What suits: the exercises of the same **main** muscle (the first of `muscle_tags`). Only when there are none, those where it is an additional one. An exercise that knows only its part of the body («Ноги», «Спина») gets the exercises of that part. The chest never stands in for the legs.
- The order (#281), each rule inside the previous one: the same type of movement (a press for a press, by column J of the sheet, or by the name for an own or an old card) → what the person has already done → classic (#275) → more shared additional muscles → the alphabet. So a leg press is followed by the other leg presses, then the classic exercises of the front of the thigh.
- Equipment (#202): the app keeps no list of what a gym has, so nothing is hidden and nothing is marked. «Already done» stands for it: an exercise with at least one ticked set in any of the person's workouts is raised, and an old card counts for the rebuilt one it is mapped to. The owner chose this over a list «Моё оборудование».
- **«Вернуть»** (#279): after a replacement the sheet shows the card «Предыдущее упражнение» with its name and the button «Вернуть» (38px, corner 12, 14px) above the tabs, on both of them. It goes **one step back** (the owner's choice over «always the first exercise»): after жим → присед → выпады the first «Вернуть» gives the squat and the card then offers the press. The exercise comes back with its plan, note and execution settings. Choosing in the list an exercise the card already had goes back to it the same way. Ten steps are kept.
- Sets already entered stay as they are on a replacement and on a return, as before.
- No «Заменить» in the program editor: the owner left the replacement in the workout only.
- Data: `workout_session_exercises.replaced_from` (jsonb: the exercise that stood in the row just before, with its plan, note and settings and with its own `replaced_from` inside; null when nothing was replaced) and the function `performed_exercise_ids()`, migration `20261224160000_exercise_replacement.sql`.
- Code: `src/lib/exerciseReplacement.js` (`replacementSuggestions`), `ReplaceExerciseDialog.jsx`, the `replacing` prop of `ExerciseLibraryPicker.jsx`, `replaceSessionExercise` / `restoreSessionExercise` / `listPerformedExerciseIds` in `src/lib/workoutSessions.js`, `src/replace-exercise.css`. Checks: `tests/exercise-replacement.mjs` (`test:workout-ui`), `tests/exercise-replacement-db.mjs` (`test:lifecycle`), the scenario of the exercise card and the journeys «Т11», «Т30» of the tester.

## Sections loaded on demand — December 2026 (#212)
- The whole app used to be one file of 1154 KB (335 KB packed) that a phone loaded before the first screen. The start file now holds what a person opens every day, «Главная», «Тренировки» and the running workout: 955 KB (278 KB packed), 17 % less. «Статистика», «Питание», «Спортпит», the program editor, «Профиль», «Настройки» and the screens of the menu («Подписка», «Политика конфиденциальности», «Поддержка», «Частые вопросы») are seven files of their own, 12–52 KB each.
- A section is asked for when it is first opened. Once the first screen stands and the phone is idle, the rest is fetched in the background (not for a person who has «экономия трафика» on), so a tap usually opens a section at once and a weak network later has nothing left to break.
- While the file is on its way the section shows **«Загружаем раздел…»** with a small spinner in its place (14px, muted, centred); it appears after a quarter of a second, so a file that arrives at once does not blink. The bottom navigation stays and works.
- A file that did not arrive is **«Раздел не загрузился»** (16px) with «Проверьте интернет и повторите.» (14px) and the button **«Повторить»** (38px, corner 12, 14px). It is not «Что-то пошло не так»: nothing is reported as an error, the rest of the app works, and the section opens as soon as the request passes.
- When a new version was published, the files of the version on the phone are gone from the site. A second failure in a row with the site in reach (it answers `version.json`) therefore opens the app anew, which brings the new files.
- No `React.lazy`: it remembers a failed request for good and hands a failure to the error screen. `onDemand` in `src/lib/onDemandSection.jsx` keeps one request for all askers and forgets a failed one.
- The stylesheets of the seven files stay in the start file, in the order they always had: each screen has a `<Screen>.styles.js` beside it that lists them, imported by `App.jsx` where the screen was imported. Loaded with the section, they would come after `type-scale.css` and `control-sizes.css` and win over them. The built stylesheet was compared with the one before the change: byte for byte the same, plus the new block. A stylesheet added to a screen loaded on demand goes into its `.styles.js`; the test prints the list.
- Code: `src/lib/onDemandSection.jsx`, `src/components/SectionLoadState.jsx`, `src/section-on-demand.css`, `src/App.jsx`. Checks: `tests/on-demand-sections.mjs` (`test:mobile`) and the journey «М23» of the tester, which holds the file of a section, drops it and lets it through.
