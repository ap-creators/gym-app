import { supabase } from './supabase.js';
import { normalizeCatalogSearch } from './exerciseCatalogV2.js';
import { signVariationMedia } from './exerciseVariationSelection.js';
import { collapseImplementFamilies, implementSearchText } from './exerciseImplements.js';

const CATALOG_V2_ENABLED = import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true';
// Use short pages: the PostgREST API may cap a requested 500-row page at 100.
// A shortened response must not be mistaken for the end of the catalog.
const EXERCISE_LIST_PAGE_SIZE = 100;

// The base is being rebuilt sheet by sheet. All earlier system IDs remain
// in the database for program and session FKs but cannot enter pickers.
export const REBUILT_BASE_SHEETS = ['Упражнения (Ноги) список', 'Упражнения (Грудь) список', 'Упражнения (Руки) список', 'Упражнения (Плечи) список', 'Упражнения (Спина) список'];
const isRebuiltSharedExercise = row => !row?.owner_id
  && row?.status !== 'retired' && REBUILT_BASE_SHEETS.includes(row?.source_sheet);
const isAvailableExercise = row => row?.owner_id
  ? !isRemovedCustomExercise(row)
  : (row?.status === 'published' || isRebuiltSharedExercise(row));


// Classic exercises (#275): the well-known basics of each muscle group, marked with a star in the
// lists and offered alone by «Классика». The owner agreed the list by name; it is kept by the stable
// `canonical_key` of the rebuilt sheets, so a renamed exercise stays classic. An own exercise is never one.
const CLASSIC_EXERCISE_ROWS = {
  legs: [2, 3, 6, 7, 10, 21, 23, 31, 33, 41, 46, 48, 49, 53, 56, 59, 60, 69, 70, 78, 80, 89, 90, 104],
  chest: [1, 2, 11, 12, 24, 30, 37, 39, 43, 64],
  back: [2, 3, 17, 21, 27, 32, 38, 42, 45, 49, 50, 57],
  arms: [2, 3, 15, 21, 23, 25, 30, 34, 41],
  shoulders: [1, 14, 16, 29, 35, 39, 46, 47, 52],
};
export const CLASSIC_EXERCISE_KEYS = new Set(Object.entries(CLASSIC_EXERCISE_ROWS)
  .flatMap(([sheet, rows]) => rows.map(row => `rebuild_${sheet}_${row}`)));
export function isClassicExercise(exercise) {
  return !exercise?.owner_id && CLASSIC_EXERCISE_KEYS.has(exercise?.canonical_key ?? exercise?.canonicalKey);
}

const EXERCISE_VIDEOS_BUCKET = 'exercise-videos';
const EXERCISE_PHOTOS_BUCKET = 'exercise-photos';
const MAX_PHOTO_SIZE = 8 * 1024 * 1024;
export const MAX_EXERCISE_PHOTOS = 10;
const PHOTO_EXTENSIONS = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' };
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
const VIDEO_EXTENSIONS = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
// ON DELETE RESTRICT reports 23503 before PostgreSQL 18 and 23001 since.
const REFERENCED_ROW_ERRORS = ['23503', '23001'];

// A retired private row stays readable for programs and history, but is no longer offered.
const isRemovedCustomExercise = row => Boolean(row?.owner_id) && row.status === 'retired';

export const EXERCISE_MUSCLE_GROUPS = ['Все', 'Грудь', 'Грудные', 'Передняя дельта', 'Средняя дельта', 'Задняя дельта', 'Плечи', 'Трапеция', 'Ромбовидные', 'Широчайшие', 'Большая круглая', 'Разгибатели спины', 'Поднимающая лопатку', 'Спина', 'Пресс', 'ППБ', 'ЗПП', 'Икроножные', 'Приводящие', 'Бицепс', 'Предплечья', 'Икры', 'Трицепс', 'Ягодицы', 'Всё тело'];
export const EXERCISE_EQUIPMENT = ['Все', 'Гакк', 'Гантели', 'Штанга', 'Смит', 'Турник', 'Свой вес', 'Гравитрон', 'Гири', 'Тренажёр'];

// The imported legs list has movement_type="Силовое" for every row and no
// movement_pattern_id. Derive the movement pattern from the full exercise name;
// do not rewrite historical movement_type or change referenced exercise IDs.
export const EXERCISE_MOVEMENT_TYPES = [
  'Все', 'Присед', 'Выпад', 'Жим', 'Разгибание', 'Сгибание', 'Тяга',
  'Подъём', 'Сведение', 'Отведение', 'Мах', 'Удержание', 'Прыжок',
  'Приседания', 'Выпады', 'Жим ногами', 'Зашагивания', 'Разгибания',
  'Сгибания', 'Рывок', 'Тяга', 'Ягодичный мост', 'Подъёмы на носки',
  'Наклоны', 'Сведение', 'Разведение', 'Отведение', 'Махи',
  'Гиперэкстензия', 'Статические удержания', 'Прыжки', 'Другое',
];

export function exerciseMovementType(exercise) {
  const explicit = String(exercise?.movement_filter_type || exercise?.movement_pattern_name_ru || '').trim();
  if (explicit && explicit !== 'Силовое' && explicit !== 'Пользовательское') return explicit;
  const name = String(exercise?.name || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');
  if (/выпрыг|прыж/.test(name)) return 'Прыжки';
  if (/статическ.*удержан/.test(name)) return 'Статические удержания';
  if (/присед/.test(name)) return 'Приседания';
  if (/выпад/.test(name)) return 'Выпады';
  if (/жим ногами/.test(name)) return 'Жим ногами';
  if (/зашагив|power runner/.test(name)) return 'Зашагивания';
  if (/разгибан/.test(name)) return 'Разгибания';
  if (/сгибан/.test(name)) return 'Сгибания';
  if (/рывок/.test(name)) return 'Рывок';
  if (/становая тяга|румынская тяга/.test(name)) return 'Тяга';
  if (/ягодичн.*мост|подъем таза/.test(name)) return 'Ягодичный мост';
  if (/подъем.*на носки/.test(name)) return 'Подъёмы на носки';
  if (/наклон.*вперед|good morning/.test(name)) return 'Наклоны';
  if (/сведен/.test(name)) return 'Сведение';
  if (/разведен/.test(name)) return 'Разведение';
  if (/отведен/.test(name)) return 'Отведение';
  if (/махи/.test(name)) return 'Махи';
  if (/гиперэкстенз/.test(name)) return 'Гиперэкстензия';
  return 'Другое';
}

export function exerciseMovementFilterOptions(exercises = []) {
  const types = new Set((exercises || []).map(exerciseMovementType));
  // The list names «Тяга», «Сведение» and «Отведение» twice: offer each type once.
  const ordered = [...new Set(EXERCISE_MOVEMENT_TYPES.slice(1))].filter(type => types.has(type));
  const extras = [...types].filter(type => !EXERCISE_MOVEMENT_TYPES.includes(type))
    .sort((a, b) => a.localeCompare(b, 'ru'));
  return ['Все', ...ordered, ...extras];
}

// Keep original database values from the source sheet, but show the compact
// user-approved muscle labels throughout the UI. "ЗПП" is intentional.
export function displayMuscleTag(value) {
  const label = String(value ?? '').trim();
  const key = label.toLocaleLowerCase('ru').replace(/ё/g, 'е');
  if (key.startsWith('задняя поверхность бедра') || key === 'зпб' || key === 'зпп') return 'ЗПП';
  if (key.startsWith('передняя поверхность бедра') || key === 'ппб') return 'ППБ';
  return label;
}

// Ordered muscle tags from the rebuilt exercise sheet (primary comes first).
// Historical and own exercises keep their single-group fallback.
export function exerciseMuscleTags(exercise) {
  const tags = Array.isArray(exercise?.muscle_tags)
    ? exercise.muscle_tags.filter(tag => typeof tag === 'string' && tag.trim()).slice(0, 3).map(displayMuscleTag)
    : [];
  return tags.length ? tags : [exercise?.display_muscle_group || exercise?.muscle_group].filter(Boolean).map(displayMuscleTag);
}

// Groups offered for a user's own exercise. The finer ones are filtered under a main
// group by normalizeExerciseMuscleGroup (Квадрицепсы → Ноги); Предплечья and Шея get
// their own filter option once an exercise uses them.
export const CUSTOM_EXERCISE_MUSCLE_GROUPS = [
  'Грудь', 'Грудные', 'Передняя дельта', 'Средняя дельта', 'Задняя дельта', 'Спина', 'Трапеции', 'Трапеция', 'Ромбовидные', 'Широчайшие', 'Большая круглая', 'Разгибатели спины', 'Поднимающая лопатку', 'Поясница', 'Плечи', 'Бицепс', 'Трицепс', 'Предплечья', 'Пресс',
  'Ягодицы', 'Ноги', 'ППБ', 'ЗПП', 'Икроножные', 'Квадрицепсы', 'Бицепс бедра', 'Приводящие', 'Отводящие', 'Икры', 'Шея', 'Всё тело', 'Кардио',
];
export const EXERCISE_MUSCLE_GROUP_OTHER = 'Другое';
export const MAX_MUSCLE_GROUP_LENGTH = 40;

const collapseSpaces = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const muscleGroupKey = value => collapseSpaces(value).toLocaleLowerCase('ru').replace(/ё/g, 'е');
const RESERVED_MUSCLE_GROUP_KEYS = new Set(['все', 'другое']);

function typedMuscleGroupError(value) {
  if (!value) return 'Введите название группы мышц.';
  if (value.length > MAX_MUSCLE_GROUP_LENGTH) return `Название группы мышц — не длиннее ${MAX_MUSCLE_GROUP_LENGTH} символов.`;
  if (!/\p{L}/u.test(value)) return 'Название группы мышц должно содержать буквы.';
  if (RESERVED_MUSCLE_GROUP_KEYS.has(muscleGroupKey(value))) return 'Введите конкретную группу мышц.';
  return '';
}

// The draft keeps the select value and the text typed after «Другое» separately, so
// typing a name that matches a list item does not flip the form back to the select.
export function muscleGroupChoiceError({ muscleGroup, customMuscleGroup = '' } = {}) {
  if (muscleGroup === EXERCISE_MUSCLE_GROUP_OTHER) return typedMuscleGroupError(collapseSpaces(customMuscleGroup));
  return CUSTOM_EXERCISE_MUSCLE_GROUPS.includes(muscleGroup) ? '' : 'Выберите группу мышц.';
}

// Main muscle plus up to two distinct, optional secondary groups.
export function customExerciseMuscleTags(choice = {}) {
  const primary = resolveExerciseMuscleGroup(choice);
  const secondary = Array.isArray(choice.additionalMuscleGroups)
    ? choice.additionalMuscleGroups.map(value => collapseSpaces(value)).filter(Boolean)
    : [];
  if (secondary.length > 2) throw new Error('Можно выбрать не больше двух дополнительных групп мышц.');
  if (secondary.some(group => !CUSTOM_EXERCISE_MUSCLE_GROUPS.includes(group))) {
    throw new Error('Выберите дополнительную группу мышц из списка.');
  }
  const tags = [primary, ...secondary];
  if (new Set(tags.map(muscleGroupKey)).size !== tags.length) {
    throw new Error('Группы мышц не должны повторяться.');
  }
  return tags;
}

export function customExerciseMuscleTagsError(choice = {}) {
  try {
    customExerciseMuscleTags(choice);
    return '';
  } catch (error) {
    return error.message;
  }
}

export function resolveExerciseMuscleGroup(choice = {}) {
  const error = muscleGroupChoiceError(choice);
  if (error) throw new Error(error);
  if (choice.muscleGroup !== EXERCISE_MUSCLE_GROUP_OTHER) return choice.muscleGroup;
  const typed = collapseSpaces(choice.customMuscleGroup);
  const known = CUSTOM_EXERCISE_MUSCLE_GROUPS.find(group => muscleGroupKey(group) === muscleGroupKey(typed));
  return known || typed.charAt(0).toLocaleUpperCase('ru') + typed.slice(1);
}

// Opens a saved exercise in the form: list values go to the select, anything else to «Другое».
export function muscleGroupDraft(value) {
  const clean = collapseSpaces(value);
  return CUSTOM_EXERCISE_MUSCLE_GROUPS.includes(clean)
    ? { muscleGroup: clean, customMuscleGroup: '' }
    : { muscleGroup: EXERCISE_MUSCLE_GROUP_OTHER, customMuscleGroup: clean };
}

// The shared catalog keeps the main groups. Own exercises add the groups that do not fold
// into one of them, so an exercise saved with «Шея» can still be found by its group.
export function exerciseMuscleGroupFilterOptions(ownExercises = []) {
  const extra = new Set();
  for (const exercise of ownExercises) {
    const group = normalizeExerciseMuscleGroup(exercise?.muscle_group);
    if (group !== 'Ноги' && !EXERCISE_MUSCLE_GROUPS.includes(group)) extra.add(group);
  }
  return [...EXERCISE_MUSCLE_GROUPS, ...[...extra].sort((a, b) => a.localeCompare(b, 'ru'))];
}

export function normalizeExerciseMuscleGroup(value) {
  const source = String(value || '').trim();
  const lower = source.toLocaleLowerCase('ru');
  if (!source) return 'Всё тело';
  if (lower.startsWith('трапец') || lower.startsWith('поясниц')) return 'Спина';
  if (lower.startsWith('квадрицеп') || lower.startsWith('бицепс бедр') || lower === 'ппб' || lower === 'зпп') return 'Ноги';
  if (lower.startsWith('отвод')) return 'Ягодицы';
  if (lower.startsWith('груд')) return 'Грудь';
  if (lower.startsWith('плеч')) return 'Плечи';
  if (lower.startsWith('спин')) return 'Спина';
  if (lower === 'кор' || lower.includes('пресс')) return 'Пресс';
  if (lower.startsWith('ног') || lower.includes('привод')) return 'Ноги';
  if (lower.startsWith('бицеп')) return 'Бицепс';
  if (lower === 'голень' || lower.includes('икр')) return 'Икры';
  if (lower.startsWith('трицеп')) return 'Трицепс';
  if (lower.startsWith('ягод')) return 'Ягодицы';
  if (lower === 'функционал' || lower === 'кардио' || lower.includes('всё тело') || lower.includes('все тело')) return 'Всё тело';
  return source;
}

export function normalizeExerciseEquipment(exercise) {
  const explicit = String(exercise?.equipment_filter || exercise?.equipment || '').trim();
  if (explicit) return explicit;
  const source = `${exercise?.name || ''} ${exercise?.movement_type || ''}`.toLocaleLowerCase('ru');
  if (source.includes('гакк')) return 'Гакк';
  if (source.includes('гантел')) return 'Гантели';
  if (source.includes('штанг')) return 'Штанга';
  if (source.includes('смит')) return 'Смит';
  if (source.includes('гравитрон')) return 'Гравитрон';
  if (source.includes('гир')) return 'Гири';
  if (source.includes('турник') || source.includes('подтяг')) return 'Турник';
  if (source.includes('отжим') || source.includes('планк') || source.includes('скручив') || source.includes('выпрыг')) return 'Свой вес';
  return 'Тренажёр';
}

async function signedVideoUrl(videoPath) {
  if (!videoPath) return null;
  const { data, error } = await supabase.storage.from(EXERCISE_VIDEOS_BUCKET).createSignedUrl(videoPath, 60 * 60);
  return error ? null : (data?.signedUrl ?? null);
}

export function exercisePhotoPaths(row) {
  const ordered = Array.isArray(row?.photo_paths) ? row.photo_paths.filter(Boolean) : [];
  return ordered.length ? ordered : (row?.photo_path ? [row.photo_path] : []);
}

async function signedPhotoUrl(photoPath) {
  if (!photoPath) return null;
  const { data, error } = await supabase.storage.from(EXERCISE_PHOTOS_BUCKET).createSignedUrl(photoPath, 60 * 60);
  return error ? null : (data?.signedUrl ?? null);
}

async function signedPhotoUrls(paths) {
  return Promise.all(paths.map(signedPhotoUrl));
}

function mapExercise(row, userId, resolvedVideoUrl = null, photoUrls = []) {
  const photoPaths = exercisePhotoPaths(row);
  const resolvedPhotos = photoPaths.map((path, index) => ({ path, url: photoUrls[index] || null }));
  const accessibleUrls = resolvedPhotos.map(photo => photo.url).filter(Boolean);
  return {
    ...row,
    photo_path: photoPaths[0] || null,
    photo_paths: photoPaths,
    // Own exercises show the group exactly as chosen or typed; shared rows use the main groups.
    display_muscle_group: (row.owner_id && collapseSpaces(row.muscle_group))
      || (Array.isArray(row.muscle_tags) ? displayMuscleTag(row.muscle_tags[0]) : null)
      || normalizeExerciseMuscleGroup(row.primary_group_name_ru || row.muscle_group),
    equipment: normalizeExerciseEquipment(row),
    isMine: Boolean(row.owner_id && row.owner_id === userId),
    resolvedVideoUrl: resolvedVideoUrl || row.video_url || null,
    resolvedPhotos,
    resolvedPhotoUrls: accessibleUrls,
    resolvedPhotoUrl: accessibleUrls[0] || null,
  };
}

async function currentUser() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Сессия истекла. Войдите в аккаунт ещё раз.');
  return user;
}

async function mapExercises(rows, userId) {
  return Promise.all((rows || []).map(async row => {
    const [video, photos, variation_axes] = await Promise.all([
      signedVideoUrl(row.video_path),
      signedPhotoUrls(exercisePhotoPaths(row)),
      signVariationMedia(row.variation_axes, signedVideoUrl),
    ]);
    return mapExercise({ ...row, variation_axes }, userId, video, photos);
  }));
}

async function loadCatalogRows({ canonical = CATALOG_V2_ENABLED } = {}) {
  const rows = [];
  for (let offset = 0; ;) {
    const result = await supabase.from(canonical ? 'exercise_catalog_v2' : 'exercises')
      .select('*', { count: 'exact' }).order('name', { ascending: true }).order('id', { ascending: true }).range(offset, offset + EXERCISE_LIST_PAGE_SIZE - 1);
    if (result.error) return result;
    const page = result.data || [];
    rows.push(...page);
    if (typeof result.count === 'number' && rows.length >= result.count) return { data: rows, error: null };
    if (typeof result.count !== 'number' && page.length < EXERCISE_LIST_PAGE_SIZE) return { data: rows, error: null };
    if (!page.length) return { data: rows, error: new Error('Каталог загружен не полностью.') };
    offset += page.length;
  }
}

async function loadRebuiltBaseRows() {
  const rows = [];
  for (let offset = 0; ;) {
    const result = await supabase.from('exercises')
      .select('*', { count: 'exact' }).is('owner_id', null).in('source_sheet', REBUILT_BASE_SHEETS)
      .neq('status', 'retired')
      .order('name', { ascending: true }).order('id', { ascending: true })
      .range(offset, offset + EXERCISE_LIST_PAGE_SIZE - 1);
    if (result.error) return result;
    const page = result.data || [];
    rows.push(...page);
    if (typeof result.count === 'number' && rows.length >= result.count) return { data: rows, error: null };
    if (typeof result.count !== 'number' && page.length < EXERCISE_LIST_PAGE_SIZE) return { data: rows, error: null };
    if (!page.length) return { data: rows, error: new Error('Каталог загружен не полностью.') };
    offset += page.length;
  }
}

// Hidden search aliases are stored separately from visible muscle/equipment tags.
// Fetch only aliases for exercises available to the current browser session.
async function loadExerciseSearchAliases(exerciseIds) {
  const aliasesById = new Map();
  const ids = [...new Set((exerciseIds || []).filter(Boolean))];
  for (let offset = 0; offset < ids.length; offset += 80) {
    const { data, error } = await supabase.from('exercise_aliases')
      .select('exercise_id,alias').in('exercise_id', ids.slice(offset, offset + 80));
    if (error) {
      console.warn('Не удалось загрузить поисковые названия упражнений.', error);
      return new Map();
    }
    for (const item of data || []) {
      if (!item.exercise_id || !item.alias) continue;
      const entries = aliasesById.get(item.exercise_id) || [];
      if (!entries.some(entry => entry.alias === item.alias)) entries.push({ alias: item.alias });
      aliasesById.set(item.exercise_id, entries);
    }
  }
  return aliasesById;
}

export async function listExerciseLibrary({ includeLegacy = false } = {}) {
  // Keep the argument for existing callers; browsing the complete historical
  // database is no longer an option after the deliberate base reset.
  void includeLegacy;
  const user = await currentUser();
  const [exerciseResult, recentResult, photoResult, rebuiltResult] = await Promise.all([
    loadCatalogRows(),
    supabase.from('user_recent_exercises').select('exercise_id, last_used_at')
      .eq('user_id', user.id).order('last_used_at', { ascending: false }).limit(5),
    supabase.from('exercises').select('id,photo_path,photo_paths').eq('owner_id', user.id),
    loadRebuiltBaseRows(),
  ]);
  if (exerciseResult.error || rebuiltResult.error) throw new Error('Не удалось загрузить базу упражнений.');
  if (photoResult.error) throw new Error('Не удалось загрузить фотографии ваших упражнений.');
  if (recentResult.error) throw new Error('Не удалось загрузить недавние упражнения.');

  const photoFields = new Map((photoResult.data || []).map(item => [item.id, item]));
  const byId = new Map();
  for (const row of [...(exerciseResult.data || []), ...(rebuiltResult.data || [])]) {
    if (!isAvailableExercise(row)) continue;
    // The rebuilt sheet entry carries variation_axes, while the old V2 view
    // does not. Prefer that richer row when both sources contain the same ID.
    if (isRebuiltSharedExercise(row) || !byId.has(row.id)) byId.set(row.id, row);
  }
  const rows = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const searchAliases = await loadExerciseSearchAliases(rows.map(row => row.id));
  const all = await mapExercises(rows.map(row => {
    const exercise = row.owner_id === user.id ? { ...row, ...photoFields.get(row.id) } : row;
    return {
      ...exercise,
      aliases: [...(Array.isArray(exercise.aliases) ? exercise.aliases : []), ...(searchAliases.get(row.id) || [])],
    };
  }), user.id);
  const availableById = new Map(all.map(row => [row.id, row]));
  // Recent exercises must not resurrect retired or legacy-only system cards.
  const recent = (recentResult.data || []).map(item => availableById.get(item.exercise_id)).filter(Boolean);
  const mine = all.filter(row => row.isMine)
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return { all, mine, recent };
}

export async function listMyExercises() {
  const user = await currentUser();
  const { data, error } = await supabase.from('exercises').select('*')
    .eq('owner_id', user.id).neq('status', 'retired')
    .order('created_at', { ascending: false }).order('id', { ascending: true });
  if (error) throw new Error('Не удалось загрузить ваши упражнения.');
  return mapExercises(data, user.id);
}

function validatePhotoFile(photoFile) {
  if (!photoFile) return;
  if (!PHOTO_EXTENSIONS[photoFile.type]) throw new Error('Фото должно быть в формате JPEG, PNG или WebP.');
  if (photoFile.size > MAX_PHOTO_SIZE) throw new Error('Размер фото не должен превышать 8 МБ.');
}

function requestedPhotoFiles(photoFiles, photoFile = null) {
  return Array.isArray(photoFiles) && photoFiles.length ? photoFiles : (photoFile ? [photoFile] : []);
}

function validatePhotoGallery(files, existingCount = 0) {
  if (files.length + existingCount > MAX_EXERCISE_PHOTOS) {
    throw new Error(`Для одного упражнения можно добавить до ${MAX_EXERCISE_PHOTOS} фото.`);
  }
  files.forEach(validatePhotoFile);
}
async function uploadExercisePhoto(userId, exerciseId, photoFile) {
  const path = `${userId}/${exerciseId}/${crypto.randomUUID()}.${PHOTO_EXTENSIONS[photoFile.type]}`;
  const { error } = await supabase.storage.from(EXERCISE_PHOTOS_BUCKET).upload(path, photoFile, {
    cacheControl: '3600', contentType: photoFile.type, upsert: false,
  });
  if (error) throw new Error('Не удалось загрузить фото упражнения.');
  return path;
}

function validateVideoFile(videoFile) {
  if (!videoFile) return;
  if (!VIDEO_EXTENSIONS[videoFile.type]) throw new Error('Видео должно быть в формате MP4, WEBM или MOV.');
  if (videoFile.size > MAX_VIDEO_SIZE) throw new Error('Размер видео не должен превышать 100 МБ.');
}

async function uploadExerciseVideo(userId, exerciseId, videoFile) {
  const path = `${userId}/${exerciseId}/${crypto.randomUUID()}.${VIDEO_EXTENSIONS[videoFile.type]}`;
  const { error } = await supabase.storage.from(EXERCISE_VIDEOS_BUCKET).upload(path, videoFile, {
    cacheControl: '3600', contentType: videoFile.type, upsert: false,
  });
  if (error) throw new Error('Не удалось загрузить видео упражнения.');
  return path;
}

function normalizeOptionalUrl(value) {
  const clean = String(value || '').trim();
  if (!clean) return null;
  try {
    const url = new URL(clean);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
    return url.toString();
  } catch {
    throw new Error('Введите корректную ссылку на видео.');
  }
}

export async function createCustomExercise({ name, muscleGroup, customMuscleGroup = '', additionalMuscleGroups = [], equipment, description = '', videoUrl = '', videoFile = null, photoFile = null, photoFiles = [] }) {
  const user = await currentUser();
  const cleanName = String(name || '').trim();
  const cleanDescription = String(description || '').trim();
  if (!cleanName) throw new Error('Введите название упражнения.');
  const muscleTags = customExerciseMuscleTags({ muscleGroup, customMuscleGroup, additionalMuscleGroups });
  const cleanMuscleGroup = muscleTags[0];
  if (!EXERCISE_EQUIPMENT.includes(equipment) || equipment === 'Все') throw new Error('Выберите оборудование.');
  validateVideoFile(videoFile);
  const selectedPhotos = requestedPhotoFiles(photoFiles, photoFile);
  validatePhotoGallery(selectedPhotos);
  if (videoFile && String(videoUrl || '').trim()) throw new Error('Добавьте либо видеофайл, либо ссылку на видео.');
  const cleanVideoUrl = normalizeOptionalUrl(videoUrl);

  const { data, error } = await supabase
    .from('exercises')
    .insert({
      owner_id: user.id,
      name: cleanName,
      muscle_group: cleanMuscleGroup,
      muscle_tags: muscleTags,
      equipment,
      exercise_type: 'Пользовательское',
      movement_type: 'Пользовательское',
      difficulty: 1,
      description: cleanDescription || null,
      video_url: cleanVideoUrl,
    })
    .select('id, name, muscle_group, target_muscle, synergists, exercise_type, difficulty, movement_type, technique, notes, description, video_url, video_path, photo_path, photo_paths, equipment, muscle_tags, owner_id, created_at')
    .single();
  if (error || !data) {
    console.error('Unable to save custom exercise:', error);
    throw new Error('Не удалось сохранить упражнение.');
  }

  let videoPath = null;
  const uploadedPhotos = [];
  try {
    if (videoFile) videoPath = await uploadExerciseVideo(user.id, data.id, videoFile);
    for (const file of selectedPhotos) {
      uploadedPhotos.push(await uploadExercisePhoto(user.id, data.id, file));
    }
    if (videoPath || uploadedPhotos.length) {
      const { error: attachError } = await supabase.from('exercises').update({
        ...(videoPath ? { video_path: videoPath } : {}),
        photo_path: uploadedPhotos[0] || null,
        photo_paths: uploadedPhotos,
      }).eq('id', data.id).eq('owner_id', user.id);
      if (attachError) throw new Error('Не удалось привязать медиафайлы к упражнению.');
    }
  } catch (error) {
    await Promise.all([
      videoPath ? supabase.storage.from(EXERCISE_VIDEOS_BUCKET).remove([videoPath]) : Promise.resolve(),
      uploadedPhotos.length ? supabase.storage.from(EXERCISE_PHOTOS_BUCKET).remove(uploadedPhotos) : Promise.resolve(),
    ]);
    await supabase.from('exercises').delete().eq('id', data.id).eq('owner_id', user.id);
    throw error;
  }
  const [signedVideo, signedPhotos] = await Promise.all([
    signedVideoUrl(videoPath),
    signedPhotoUrls(uploadedPhotos),
  ]);
  return mapExercise({
    ...data, video_path: videoPath, photo_path: uploadedPhotos[0] || null, photo_paths: uploadedPhotos,
  }, user.id, signedVideo, signedPhotos);
}

export async function markExerciseRecent(exerciseId) {
  if (!exerciseId) return;
  const user = await currentUser();
  const { error } = await supabase.from('user_recent_exercises').upsert({
    user_id: user.id,
    exercise_id: exerciseId,
    last_used_at: new Date().toISOString(),
  }, { onConflict: 'user_id,exercise_id' });
  if (error) console.error('Unable to update recent exercises:', error);
}

export async function updateCustomExercise(exerciseId, {
  name, muscleGroup, customMuscleGroup = '', additionalMuscleGroups = [], equipment, description = '',
  photoFile = null, photoFiles = [], removePhoto = false, removedPhotoPaths = [],
  videoUrl, videoFile = null, removeVideoFile = false,
}) {
  const user = await currentUser();
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.length > 100) throw new Error('Введите название длиной до 100 символов.');
  const muscleTags = customExerciseMuscleTags({ muscleGroup, customMuscleGroup, additionalMuscleGroups });
  const cleanMuscleGroup = muscleTags[0];
  if (!EXERCISE_EQUIPMENT.includes(equipment) || equipment === 'Все') throw new Error('Выберите оборудование.');
  validateVideoFile(videoFile);
  if (videoFile && String(videoUrl || '').trim()) throw new Error('Добавьте либо видеофайл, либо ссылку на видео.');
  // An omitted videoUrl keeps the saved link; an empty one clears it.
  const cleanVideoUrl = videoUrl === undefined ? undefined : normalizeOptionalUrl(videoUrl);
  const selectedPhotos = requestedPhotoFiles(photoFiles, photoFile);
  const { data: previous, error: lookupError } = await supabase.from('exercises')
    .select('id,photo_path,photo_paths,video_path,video_url').eq('id', exerciseId).eq('owner_id', user.id).single();
  if (lookupError || !previous) throw new Error('Своё упражнение не найдено.');
  const previousPaths = exercisePhotoPaths(previous);
  const removed = new Set(removePhoto ? previousPaths : removedPhotoPaths);
  const keptPaths = previousPaths.filter(path => !removed.has(path));
  validatePhotoGallery(selectedPhotos, keptPaths.length);
  const uploadedPaths = [];
  let uploadedVideoPath = null;
  try {
    for (const file of selectedPhotos) {
      uploadedPaths.push(await uploadExercisePhoto(user.id, exerciseId, file));
    }
    if (videoFile) uploadedVideoPath = await uploadExerciseVideo(user.id, exerciseId, videoFile);
    const nextPaths = [...keptPaths, ...uploadedPaths];
    const nextVideoPath = uploadedVideoPath || ((removeVideoFile || cleanVideoUrl) ? null : previous.video_path);
    const nextVideoUrl = videoFile ? null : (cleanVideoUrl === undefined ? previous.video_url : cleanVideoUrl);
    const { data, error } = await supabase.from('exercises').update({
      name: cleanName,
      muscle_group: cleanMuscleGroup,
      muscle_tags: muscleTags,
      equipment,
      description: String(description).trim() || null,
      photo_path: nextPaths[0] || null,
      photo_paths: nextPaths,
      video_path: nextVideoPath,
      video_url: nextVideoUrl,
    }).eq('id', exerciseId).eq('owner_id', user.id).select('*').single();
    if (error || !data) throw new Error('Не удалось обновить своё упражнение.');

    const obsoletePaths = previousPaths.filter(path => !nextPaths.includes(path));
    if (obsoletePaths.length) {
      const { error: cleanupError } = await supabase.storage.from(EXERCISE_PHOTOS_BUCKET).remove(obsoletePaths);
      if (cleanupError) console.warn('Unable to remove old exercise photos:', cleanupError);
    }
    if (previous.video_path && previous.video_path !== nextVideoPath) {
      const { error: cleanupError } = await supabase.storage.from(EXERCISE_VIDEOS_BUCKET).remove([previous.video_path]);
      if (cleanupError) console.warn('Unable to remove old exercise video:', cleanupError);
    }
    const [video, photos] = await Promise.all([
      signedVideoUrl(data.video_path),
      signedPhotoUrls(nextPaths),
    ]);
    return mapExercise({
      ...data, photo_path: nextPaths[0] || null, photo_paths: nextPaths,
    }, user.id, video, photos);
  } catch (error) {
    if (uploadedPaths.length) {
      await supabase.storage.from(EXERCISE_PHOTOS_BUCKET).remove(uploadedPaths);
    }
    if (uploadedVideoPath) {
      await supabase.storage.from(EXERCISE_VIDEOS_BUCKET).remove([uploadedVideoPath]);
    }
    throw error;
  }
}

async function countExerciseReferences(table, exerciseId) {
  const { count, error } = await supabase.from(table)
    .select('id', { count: 'exact', head: true }).eq('exercise_id', exerciseId);
  if (error) throw new Error('Не удалось проверить, где используется упражнение.');
  return count || 0;
}

export async function getCustomExerciseUsage(exerciseId) {
  const [programs, scheduled, history] = await Promise.all([
    countExerciseReferences('program_workout_exercises', exerciseId),
    countExerciseReferences('scheduled_workout_exercises', exerciseId),
    countExerciseReferences('workout_session_exercises', exerciseId),
  ]);
  return { programs, scheduled, history, total: programs + scheduled + history };
}

// An unsaved program on this device would otherwise fail to save with a dangling exercise ID.

async function removeExerciseMedia(exercise) {
  const photoPaths = exercisePhotoPaths(exercise);
  const results = await Promise.all([
    photoPaths.length ? supabase.storage.from(EXERCISE_PHOTOS_BUCKET).remove(photoPaths) : null,
    exercise.video_path ? supabase.storage.from(EXERCISE_VIDEOS_BUCKET).remove([exercise.video_path]) : null,
  ]);
  for (const result of results) {
    if (result?.error) console.warn('Unable to remove deleted exercise media:', result.error);
  }
}

/**
 * Removes an owned exercise from the user's lists without touching saved results.
 * Programs and history reference exercises through restricting foreign keys and read
 * the current name by ID, so a used exercise is retired instead of deleted.
 */
// heldLocally(userId, exerciseId) says whether this device still refers to the exercise, as a
// program draft does. The caller passes it because this module takes no imports: tests load
// it from a data: URL. Without it the row is kept, as a draft might still need it.
export async function deleteCustomExercise(exerciseId, { heldLocally = () => true } = {}) {
  const user = await currentUser();
  const { data: exercise, error: lookupError } = await supabase.from('exercises')
    .select('id,photo_path,photo_paths,video_path').eq('id', exerciseId).eq('owner_id', user.id).single();
  if (lookupError || !exercise) throw new Error('Своё упражнение не найдено.');

  const usage = await getCustomExerciseUsage(exerciseId);
  if (usage.total === 0 && !heldLocally(user.id, exerciseId)) {
    const { data, error } = await supabase.from('exercises').delete()
      .eq('id', exerciseId).eq('owner_id', user.id).select('id');
    if (!error && data?.length) {
      await removeExerciseMedia(exercise);
      return { outcome: 'deleted', usage };
    }
    // The foreign key saw a reference the count did not: keep the row and retire it below.
    if (!REFERENCED_ROW_ERRORS.includes(error?.code)) throw new Error('Не удалось удалить упражнение.');
  }

  const { data, error } = await supabase.from('exercises').update({ status: 'retired' })
    .eq('id', exerciseId).eq('owner_id', user.id).select('id').single();
  if (error || !data) throw new Error('Не удалось удалить упражнение.');
  const { error: recentError } = await supabase.from('user_recent_exercises').delete()
    .eq('user_id', user.id).eq('exercise_id', exerciseId);
  if (recentError) console.warn('Unable to clear deleted exercise from recents:', recentError);
  return { outcome: 'retired', usage };
}

// Search of the exercise lists (#172). A query word finds an exercise by its name, its hidden search
// names and its tags: muscles and equipment. The description and the secondary muscles outside the tags
// are not searched: «разгибания» used to bring every push-up whose text mentions «разгибание рук».
const SEARCH_VOWEL_TAIL = /[аеиоуыэюяйь]+$/u;
const SEARCH_CASE_TAIL = /(?:ам|ям|ах|ях|ов|ев|ом|ем|ым|им|ых|их|ог|ег)$/u;

function exerciseSearchWords(value) {
  return normalizeCatalogSearch(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// One stem for the forms of a Russian word: «разгибания», «разгибание», «разгибаний» → «разгибан»;
// «гантели», «гантелями» → «гантел». Never shorter than three letters: «жимы» → «жим», not «ж».
export function exerciseSearchStem(word) {
  let stem = String(word ?? '');
  for (const tail of [SEARCH_VOWEL_TAIL, SEARCH_CASE_TAIL, SEARCH_VOWEL_TAIL]) {
    const shorter = stem.replace(tail, '');
    if (shorter.length >= 3) stem = shorter;
  }
  return stem;
}

// A query word matches a whole word: its beginning while it is being typed («разг»), or another form
// of it. Not the middle of a word: «жим» is not «отжимания», «сгибания» is not «разгибания».
function searchWordMatches(word, token) {
  return word.startsWith(token) || exerciseSearchStem(word) === exerciseSearchStem(token);
}

// Issue #365: a card done at one of several machines has the switch «Тренажер», and each of its options
// names its machine (`equipment_tag`). The card is found by every one of them, in the filter
// «Оборудование» and in the search: the seated row is a card of «Кроссовер» and of «Блочный тренажёр».
// The axes of added weight («Отягощение») and the like are not the machine of the card and do not count.
const MACHINE_AXIS = 'Тренажер';
export function exerciseEquipmentChoices(exercise) {
  const axis = (Array.isArray(exercise?.variation_axes) ? exercise.variation_axes : []).find(item => item?.label === MACHINE_AXIS);
  const machines = (Array.isArray(axis?.options) ? axis.options : []).map(option => String(option?.equipment_tag || '').trim()).filter(Boolean);
  return [...new Set([normalizeExerciseEquipment(exercise), ...machines])];
}
// Such a card is looked for the way its neighbours are named, «… в рычажном тренажёре»: the query
// «горизонтальная тяга в блочном тренажёре» must find it, though its own name has no «в».
function machineSearchText(exercise) {
  const machines = exerciseEquipmentChoices(exercise);
  return machines.length > 1 ? machines.map(machine => 'в ' + machine).join(' ') : '';
}

export function exerciseMatchesSearch(exercise, query) {
  const tokens = exerciseSearchWords(query);
  if (!tokens.length) return true;
  const words = exerciseSearchWords([exercise.name, exercise.family_name_ru, ...(exercise.aliases || []).map(alias => alias.alias),
    exercise.muscle_group, exercise.target_muscle, ...(exercise.muscle_tags || []), ...exerciseMuscleTags(exercise),
    exercise.equipment, exercise.equipment_name_ru, machineSearchText(exercise),
    // Issue #178: the card is still found by the name it had and by what it is done with.
    implementSearchText(exercise)].filter(Boolean).join(' '));
  return tokens.every(token => words.some(word => searchWordMatches(word, token)));
}

export function filterExerciseList(exercises, { query = '', muscleGroup = 'Все', equipment = 'Все', movementType = 'Все', classicOnly = false } = {}) {
  return (exercises || []).filter((exercise) => {
    if (classicOnly && !isClassicExercise(exercise)) return false;
    if (muscleGroup !== 'Все') {
      const broad = normalizeExerciseMuscleGroup(exercise.muscle_group);
      const specific = exerciseMuscleTags(exercise);
      const matchesSpecific = specific.includes(muscleGroup)
        || (muscleGroup === 'Икры' && specific.includes('Икроножные'))
        || (muscleGroup === 'Икроножные' && specific.includes('Икры'));
      if (broad !== muscleGroup && !matchesSpecific) return false;
    }
    if (equipment !== 'Все' && !exerciseEquipmentChoices(exercise).includes(equipment)) return false;
    if (movementType !== 'Все' && exerciseMovementType(exercise) !== movementType) return false;
    return exerciseMatchesSearch(exercise, query);
  });
}

// Issue #178: the cards of one movement, one for each implement, are one row of a list. The row is the
// card already chosen, else the classic one, else the first the list holds; the filters and the search
// still look at every card, so «Гантели» finds the movement and opens it with dumbbells.
export function listedExercises(exercises, { selectedIds = [] } = {}) {
  return collapseImplementFamilies(exercises, { selectedIds, prefer: isClassicExercise });
}

// Linked filters of the exercise lists (#254). A person goes from the first filter to the third, so
// each list offers only the values that still have exercises under the filters above it: with «Грудные»
// and «Штанга» the movement list has no «Присед». A choice that a change above leaves without exercises
// falls back to «Все», so the three filters alone never end in an empty list.
// «Классика» (#275) stands above the three: with it on, the lists offer only what the classic exercises
// have. A list without a single classic exercise, as a person's own, has no such choice at all.
export function linkedExerciseFilters(exercises, { muscleGroup = 'Все', equipment = 'Все', movementType = 'Все', classicOnly = false } = {},
  { muscleGroupOptions = EXERCISE_MUSCLE_GROUPS } = {}) {
  const classics = (exercises || []).filter(isClassicExercise);
  const hasClassics = classics.length > 0;
  const selectedClassicOnly = Boolean(classicOnly) && hasClassics;
  const list = selectedClassicOnly ? classics : (exercises || []);
  const keep = (options, value) => (options.includes(value) ? value : 'Все');

  const muscleGroups = muscleGroupOptions.filter(value => value === 'Все'
    || filterExerciseList(list, { muscleGroup: value }).length > 0);
  const selectedMuscleGroup = keep(muscleGroups, muscleGroup);
  const inMuscleGroup = filterExerciseList(list, { muscleGroup: selectedMuscleGroup });

  const present = new Set(inMuscleGroup.flatMap(exerciseEquipmentChoices));
  const equipmentOptions = [
    ...EXERCISE_EQUIPMENT.filter(value => value === 'Все' || present.has(value)),
    ...[...present].filter(value => !EXERCISE_EQUIPMENT.includes(value)).sort((a, b) => a.localeCompare(b, 'ru')),
  ];
  const selectedEquipment = keep(equipmentOptions, equipment);
  const withEquipment = filterExerciseList(inMuscleGroup, { equipment: selectedEquipment });

  const movementTypes = exerciseMovementFilterOptions(withEquipment);
  return {
    muscleGroups, equipmentOptions, movementTypes, hasClassics,
    selected: {
      muscleGroup: selectedMuscleGroup, equipment: selectedEquipment, movementType: keep(movementTypes, movementType),
      classicOnly: selectedClassicOnly,
    },
  };
}
