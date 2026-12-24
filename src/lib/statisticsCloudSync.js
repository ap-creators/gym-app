// Statistics on several devices (#205): measurements, progress photos and hearts live on the
// phone and on the server. Nothing here runs on a timer. A change made on this phone is sent at
// once, one record at a time; what other devices did is read when the screen opens, when the
// person comes back to the app, when the network returns and on a pull down.
//
// A progress photo is a file (#204): the server keeps it in Supabase Storage, the phone in
// IndexedDB (progressPhotoFiles.js), and the lists here hold only its day, its angle and the place
// of its file. A photo saved before that lies in its row as text; this module moves such photos
// to the bucket, a row at a time, after the screen has opened.
import { devicePhotoFiles, forgetPhotoUrls, newPhotoFileId, photoBlobFromDataUrl, photoFileId, photoPath, PHOTO_BUCKET } from './progressPhotoFiles.js';

const MEASUREMENTS_KEY = 'gym-statistics-measurements-v1';
const PHOTOS_KEY = 'gym-statistics-photos-v1';
const FAVORITES_KEY = 'gym-statistics-favorites-v1';
const CACHE_OWNER_KEY = 'gym-statistics-cache-owner-v1';
// What this phone changed and the server has not confirmed yet. It survives a closed app and a
// lost network, so a change is sent later instead of being lost or undone by another device.
const UNSENT_KEY = 'gym-statistics-unsent-v1';
const CACHE_KEYS = [MEASUREMENTS_KEY, PHOTOS_KEY, FAVORITES_KEY];

// Coming back to the app fires several events at once: one read of the server serves them all.
const REFRESH_QUIET_MS = 2000;
// A file of the bucket no row points to is removed when it is older than this: a file younger
// than that may be a photo another phone is saving right now.
const STRAY_FILE_AGE_MS = 24 * 60 * 60 * 1000;
const SWEEP_KEY = 'gym-statistics-photo-sweep-v1';

const KINDS = ['measurements', 'photos', 'favorites'];

function browserStorage() {
  return window.localStorage;
}

function readArray(storage, key) {
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeArray(storage, key, value) {
  storage.setItem(key, JSON.stringify(value));
}

function stable(value) {
  return JSON.stringify(value);
}

function normalizeMeasurements(items) {
  return (items || []).map((item) => ({
    ...item,
    id: String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`),
    thighs: item.thighs ?? item.hips ?? null,
    arm: item.arm ?? item.biceps ?? null,
  })).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.id).localeCompare(String(b.id)));
}

function normalizePhotos(items) {
  return (items || []).map((item) => ({
    ...item,
    id: String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`),
    angle: item.angle || 'front',
  })).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.angle).localeCompare(String(b.angle)));
}

function normalizeFavorites(items) {
  return [...new Set((items || []).filter(Boolean).map(String))].sort();
}

const NORMALIZE = { measurements: normalizeMeasurements, photos: normalizePhotos, favorites: normalizeFavorites };
const STORAGE_KEY = { measurements: MEASUREMENTS_KEY, photos: PHOTOS_KEY, favorites: FAVORITES_KEY };

// One record of a kind is known by this: a measurement by its id, a photo by its day and angle
// (a day holds one photo an angle), a heart by the id of the figure it marks.
const recordKey = {
  measurements: (item) => item.id,
  photos: (item) => `${item.date}|${item.angle}`,
  favorites: (item) => item,
};

// What makes a record another record: a photo taken anew for the same day and angle is another
// picture, and a picture has its own id.
const recordContent = {
  measurements: (item) => stable(item),
  photos: (item) => String(item.id),
  favorites: () => '',
};

function photoSignature(items) {
  return stable(normalizePhotos(items).map((item) => ({ date: item.date, angle: item.angle, id: item.id, path: item.path || null, rowId: item.rowId || null })));
}

const signature = { measurements: stable, photos: photoSignature, favorites: stable };

export function readStatisticsCache(storage = browserStorage()) {
  return {
    measurements: normalizeMeasurements(readArray(storage, MEASUREMENTS_KEY)),
    photos: normalizePhotos(readArray(storage, PHOTOS_KEY)),
    favorites: normalizeFavorites(readArray(storage, FAVORITES_KEY)),
  };
}

function emptyUnsent(merged) {
  return { merged, seq: 0, measurements: {}, photos: {}, favorites: {} };
}

// `merged` is false on a phone that has only run the app from before #205: what it keeps and the
// server does not is sent once, as that version did on every opening.
function readUnsent(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(UNSENT_KEY) || 'null');
    if (parsed && typeof parsed === 'object') return { ...emptyUnsent(Boolean(parsed.merged)), ...parsed };
  } catch {
    // An unreadable note is started anew.
  }
  return emptyUnsent(false);
}

function writeUnsent(storage, unsent) {
  storage.setItem(UNSENT_KEY, stable(unsent));
}

function mark(unsent, kind, key, op) {
  unsent.seq += 1;
  unsent[kind][key] = { op, n: unsent.seq };
}

function hasUnsent(unsent) {
  return KINDS.some((kind) => Object.keys(unsent[kind]).length > 0);
}

// Answers whether the phone kept the statistics of another person: their pictures go as well.
function prepareAccountScopedCache(storage, userId) {
  const owner = storage.getItem(CACHE_OWNER_KEY);
  const another = Boolean(owner && owner !== userId);
  if (another) {
    storage.removeItem(MEASUREMENTS_KEY);
    storage.removeItem(PHOTOS_KEY);
    storage.removeItem(FAVORITES_KEY);
    // Another person's unsent changes must never reach this account.
    writeUnsent(storage, emptyUnsent(true));
  }
  storage.setItem(CACHE_OWNER_KEY, userId);
  return another;
}

// The app from before #204 kept every picture in localStorage as text. The pictures move to the
// store of files, the list keeps what is left of a photo. A photo that still waits to be sent
// keeps its picture in the list only on a phone that has nowhere else to keep it.
async function movePicturesOutOfTheList(storage, files) {
  const kept = readArray(storage, PHOTOS_KEY);
  if (!kept.some((item) => item?.dataUrl)) return;
  const unsent = readUnsent(storage);
  const next = [];
  for (const item of normalizePhotos(kept)) {
    if (!item.dataUrl) { next.push(item); continue; }
    const blob = photoBlobFromDataUrl(item.dataUrl);
    let moved = false;
    if (blob) {
      try { await files.put(item.id, blob); moved = files.persistent !== false; } catch { moved = false; }
    }
    const waits = unsent.photos[recordKey.photos(item)]?.op === 'put' || !unsent.merged;
    if (moved || !waits) {
      const rest = { ...item };
      delete rest.dataUrl;
      next.push(rest);
    } else next.push(item);
  }
  writeArray(storage, PHOTOS_KEY, next);
}

// Keeps the new list of one kind on the phone and notes what became different, record by record:
// only those records go to the server, so two phones no longer overwrite each other's lists.
export function saveStatisticsChange(kind, next, storage = browserStorage()) {
  const keyOf = recordKey[kind];
  const contentOf = recordContent[kind];
  const before = new Map(readStatisticsCache(storage)[kind].map((item) => [keyOf(item), item]));
  const after = NORMALIZE[kind](next);
  const afterKeys = new Set(after.map(keyOf));
  const unsent = readUnsent(storage);
  after.forEach((item) => {
    const key = keyOf(item);
    if (!before.has(key) || contentOf(before.get(key)) !== contentOf(item)) mark(unsent, kind, key, 'put');
  });
  before.forEach((item, key) => {
    if (!afterKeys.has(key)) mark(unsent, kind, key, 'delete');
  });
  writeArray(storage, STORAGE_KEY[kind], after);
  writeUnsent(storage, unsent);
  return after;
}

function measurementFromRow(row) {
  return {
    id: row.client_id,
    date: row.measured_on,
    weight: row.weight == null ? null : Number(row.weight),
    waist: row.waist == null ? null : Number(row.waist),
    chest: row.chest == null ? null : Number(row.chest),
    glutes: row.glutes == null ? null : Number(row.glutes),
    thighs: row.thighs == null ? null : Number(row.thighs),
    arm: row.arm == null ? null : Number(row.arm),
    shoulders: row.shoulders == null ? null : Number(row.shoulders),
    neck: row.neck == null ? null : Number(row.neck),
    calf: row.calf == null ? null : Number(row.calf),
    forearm: row.forearm == null ? null : Number(row.forearm),
  };
}

function measurementRow(userId, item) {
  return {
    user_id: userId,
    client_id: item.id,
    measured_on: item.date,
    weight: item.weight ?? null,
    waist: item.waist ?? null,
    chest: item.chest ?? null,
    glutes: item.glutes ?? null,
    thighs: item.thighs ?? item.hips ?? null,
    arm: item.arm ?? item.biceps ?? null,
    shoulders: item.shoulders ?? null,
    neck: item.neck ?? null,
    calf: item.calf ?? null,
    forearm: item.forearm ?? null,
  };
}

// A photo whose file is in the bucket is known by that file. A photo saved before #204 has its
// picture in the row (`earlier` holds the ids of such rows): it is known by the row until moved.
function photoFromRow(row, earlier) {
  const photo = { date: row.taken_on, angle: row.angle };
  if (row.image_path && !earlier.has(row.id)) return { ...photo, id: photoFileId(row.image_path), path: row.image_path };
  return { ...photo, id: row.id, rowId: row.id };
}

// The server gives a long list in pages, a thousand rows at most. There is no limit of photos, so
// every page is asked for, by the rows that came and the number the server names: a list read
// short would make the photos missing from it look deleted and their files look stray.
const PHOTO_PAGE_ROWS = 1000;

async function everyRow(page) {
  const rows = [];
  for (;;) {
    const result = check(await page(rows.length, rows.length + PHOTO_PAGE_ROWS - 1));
    const part = result.data || [];
    rows.push(...part);
    if (typeof result.count === 'number' ? rows.length >= result.count : part.length < PHOTO_PAGE_ROWS) return rows;
    if (!part.length) throw new Error('The list of progress photos came incomplete');
  }
}

async function loadCloud(client, userId) {
  const [measurementsResult, photoRows, earlierRows, preferencesResult] = await Promise.all([
    client.from('user_statistics_measurements')
      .select('id, client_id, measured_on, weight, waist, chest, glutes, thighs, arm, shoulders, neck, calf, forearm')
      .eq('user_id', userId)
      .order('measured_on', { ascending: true }),
    // The pictures are not read here: they are files, asked for one by one when shown.
    everyRow((from, to) => client.from('user_statistics_photos')
      .select('id, taken_on, angle, image_path', { count: 'exact' })
      .eq('user_id', userId)
      .order('taken_on', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)),
    everyRow((from, to) => client.from('user_statistics_photos')
      .select('id', { count: 'exact' })
      .eq('user_id', userId)
      .not('image_data', 'is', null)
      .order('id', { ascending: true })
      .range(from, to)),
    client.from('user_statistics_preferences')
      .select('favorites')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  if (measurementsResult.error) throw measurementsResult.error;
  if (preferencesResult.error) throw preferencesResult.error;

  const earlier = new Set(earlierRows.map((row) => row.id));
  return {
    measurements: normalizeMeasurements((measurementsResult.data || []).map(measurementFromRow)),
    photos: normalizePhotos(photoRows.map((row) => photoFromRow(row, earlier))),
    earlierPhotos: [...earlier],
    favorites: normalizeFavorites(preferencesResult.data?.favorites || []),
    hasPreferences: Boolean(preferencesResult.data),
  };
}

function check(result) {
  if (result.error) throw result.error;
  return result;
}

// The records of one kind that wait to be sent, split by what must happen to them on the server.
function waiting(storage, kind) {
  const entries = Object.entries(readUnsent(storage)[kind]);
  const kept = new Map(readStatisticsCache(storage)[kind].map((item) => [recordKey[kind](item), item]));
  return {
    entries,
    puts: entries.filter(([key, entry]) => entry.op === 'put' && kept.has(key)).map(([key]) => kept.get(key)),
    deletes: entries.filter(([, entry]) => entry.op === 'delete').map(([key]) => key),
  };
}

// A record changed again while its request was on the way keeps waiting: it has a newer number.
function settle(storage, kind, entries) {
  const unsent = readUnsent(storage);
  entries.forEach(([key, entry]) => {
    if (unsent[kind][key]?.n === entry.n) delete unsent[kind][key];
  });
  writeUnsent(storage, unsent);
}

async function sendMeasurements(client, storage, userId) {
  const { entries, puts, deletes } = waiting(storage, 'measurements');
  if (!entries.length) return;
  if (deletes.length) check(await client.from('user_statistics_measurements').delete().eq('user_id', userId).in('client_id', deletes));
  if (puts.length) check(await client.from('user_statistics_measurements').upsert(puts.map((item) => measurementRow(userId, item)), { onConflict: 'user_id,client_id' }));
  settle(storage, 'measurements', entries);
}

// Removing a file is never what a photo waits for: one that stays is swept later (sweepStrayFiles).
async function removeFiles(client, paths) {
  if (!paths.length) return;
  try { await client.storage.from(PHOTO_BUCKET).remove(paths); } catch { /* swept later */ }
}

// A photo is sent as its file first and its row after it, so a row never points to nothing. Each
// photo is confirmed by itself: one that failed waits, the ones before it are not sent again.
async function sendPhotos(client, storage, files, userId) {
  const { entries, puts, deletes } = waiting(storage, 'photos');
  if (!entries.length) return;
  // Where the photos of these days lie now: the files they leave are removed after the rows.
  const days = [...new Set(entries.map(([key]) => key.split('|')[0]))];
  const rows = await everyRow((from, to) => client.from('user_statistics_photos').select('taken_on, angle, image_path', { count: 'exact' }).eq('user_id', userId).in('taken_on', days)
    .order('taken_on', { ascending: true }).order('angle', { ascending: true }).range(from, to));
  const stored = new Map(rows.map((row) => [`${row.taken_on}|${row.angle}`, row.image_path]));
  const entryOf = new Map(entries);
  const done = [];
  const left = [];
  try {
    for (const key of deletes) {
      const [date, angle] = key.split('|');
      check(await client.from('user_statistics_photos').delete().eq('user_id', userId).eq('taken_on', date).eq('angle', angle));
      if (stored.get(key)) left.push(stored.get(key));
      done.push([key, entryOf.get(key)]);
    }
    for (const item of puts) {
      const key = recordKey.photos(item);
      // A store that cannot be read now is not an empty one: the photo waits for the next round.
      const blob = await files.get(item.id) ?? photoBlobFromDataUrl(item.dataUrl);
      // The picture is not on this phone any more (the browser cleared its memory): there is
      // nothing to send, and the next read shows what the server keeps.
      if (blob) {
        const filePath = item.path || photoPath(userId, item.id, blob.type);
        check(await client.storage.from(PHOTO_BUCKET).upload(filePath, blob, { contentType: blob.type || 'image/jpeg', upsert: true }));
        check(await client.from('user_statistics_photos').upsert({ user_id: userId, taken_on: item.date, angle: item.angle, image_path: filePath, image_data: null }, { onConflict: 'user_id,taken_on,angle' }));
        if (stored.get(key) && stored.get(key) !== filePath) left.push(stored.get(key));
      }
      done.push([key, entryOf.get(key)]);
    }
    // A photo that was added and deleted before it was sent waits for nothing.
    entries.forEach(([key, entry]) => { if (entry.op === 'put' && !puts.some((item) => recordKey.photos(item) === key)) done.push([key, entry]); });
  } finally {
    settle(storage, 'photos', done);
    await removeFiles(client, left);
  }
}

// The photos saved before #204 lie in their rows as text. Each is put to the bucket as a file,
// then its row gets the place of the file and lets the text go. A row is asked for by itself, so
// no request carries more than one picture. It stops when the screen is closed (`live`).
// A photo the storage refuses (not a kind of picture it takes, too big) is left in its row and
// does not hold the photos after it; without a network nothing is moved and the round says so.
const refusedByStorage = (error) => ['400', '413', '415'].includes(String(error?.statusCode ?? error?.status ?? ''));

async function moveEarlierPhotos(client, files, userId, ids, unreadable, live) {
  for (const id of ids) {
    if (!live()) return;
    if (unreadable.has(id)) continue;
    try {
      await moveEarlierPhoto(client, files, userId, id, unreadable);
    } catch (error) {
      if (!refusedByStorage(error)) throw error;
      unreadable.add(id);
      console.error('Unable to move a progress photo to the storage:', error);
    }
  }
}

async function moveEarlierPhoto(client, files, userId, id, unreadable) {
  const row = check(await client.from('user_statistics_photos').select('id, image_path, image_data').eq('user_id', userId).eq('id', id).maybeSingle()).data;
  if (!row?.image_data) return;
  const blob = photoBlobFromDataUrl(row.image_data);
  // Not a picture the app can read: the row is left as it is.
  if (!blob) { unreadable.add(id); return; }
  const fileId = newPhotoFileId();
  const filePath = photoPath(userId, fileId, blob.type);
  check(await client.storage.from(PHOTO_BUCKET).upload(filePath, blob, { contentType: blob.type, upsert: false }));
  // The row takes the file only while it still holds the text: another phone, or this screen
  // opened twice, may have moved the photo meanwhile. Then that file stays and this one goes.
  const taken = check(await client.from('user_statistics_photos').update({ image_path: filePath, image_data: null }).eq('user_id', userId).eq('id', id).not('image_data', 'is', null).select('id')).data || [];
  if (!taken.length) { await removeFiles(client, [filePath]); return; }
  await files.put(fileId, blob).catch(() => {});
  // A version of the app from before #204 wrote a new picture over a moved photo: the file of
  // the old picture is of no use.
  if (row.image_path && row.image_path !== filePath) await removeFiles(client, [row.image_path]);
}

// A file no row points to: a removal that did not pass, a photo whose row could not be written.
// Only an old one is removed, so a photo another phone is saving right now is never touched; a
// photo that waits longer than that is sent with its file again.
async function sweepStrayFiles(client, userId, cloud, now) {
  try {
    const listed = await client.storage.from(PHOTO_BUCKET).list(userId, { limit: 1000 });
    if (listed.error) return;
    const used = new Set(cloud.photos.map((photo) => String(photo.id)));
    const stray = (listed.data || []).filter((file) => file.id && !used.has(photoFileId(file.name)) && now() - Date.parse(file.created_at) > STRAY_FILE_AGE_MS);
    await removeFiles(client, stray.map((file) => `${userId}/${file.name}`));
  } catch {
    // The next opening of the screen sweeps.
  }
}

// The pictures the phone keeps and no photo of the lists needs any more.
async function forgetUnusedPictures(storage, files) {
  try {
    for (const key of await files.keys()) {
      // The list is read at the moment of the check: a photo added meanwhile is in it.
      if (!readStatisticsCache(storage).photos.some((photo) => String(photo.id) === key)) await files.delete(key);
    }
  } catch {
    // Nothing depends on it.
  }
}

// Hearts are one list on the server: the taps of this phone are applied to the list as it is
// there now, so a heart set on another phone meanwhile stays.
async function sendFavorites(client, storage, userId) {
  const { entries } = waiting(storage, 'favorites');
  if (!entries.length) return;
  const current = check(await client.from('user_statistics_preferences').select('favorites').eq('user_id', userId).maybeSingle());
  const favorites = new Set(normalizeFavorites(current.data?.favorites || []));
  entries.forEach(([id, entry]) => { if (entry.op === 'put') favorites.add(id); else favorites.delete(id); });
  check(await client.from('user_statistics_preferences').upsert({
    user_id: userId,
    favorites: normalizeFavorites([...favorites]),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' }));
  settle(storage, 'favorites', entries);
}

// The phone that ran the app from before #205 sends once what only it keeps.
function adoptEarlierCache(storage, cloud) {
  const unsent = readUnsent(storage);
  const kept = readStatisticsCache(storage);
  ['measurements', 'photos'].forEach((kind) => {
    const known = new Set(cloud[kind].map(recordKey[kind]));
    kept[kind].forEach((item) => {
      const key = recordKey[kind](item);
      if (!known.has(key) && !unsent[kind][key]) mark(unsent, kind, key, 'put');
    });
  });
  if (!cloud.hasPreferences) kept.favorites.forEach((id) => { if (!unsent.favorites[id]) mark(unsent, 'favorites', id, 'put'); });
  unsent.merged = true;
  writeUnsent(storage, unsent);
}

// The server's lists with this phone's unsent changes laid over them: nothing typed here is
// undone by a read, and what was deleted elsewhere does not come back from this phone's memory.
function withUnsent(storage, cloud) {
  const unsent = readUnsent(storage);
  const kept = readStatisticsCache(storage);
  const next = {};
  KINDS.forEach((kind) => {
    const keyOf = recordKey[kind];
    const records = new Map(cloud[kind].map((item) => [keyOf(item), item]));
    const mine = new Map(kept[kind].map((item) => [keyOf(item), item]));
    Object.entries(unsent[kind]).forEach(([key, entry]) => {
      if (entry.op === 'delete') records.delete(key);
      else if (mine.has(key)) records.set(key, mine.get(key));
    });
    next[kind] = NORMALIZE[kind]([...records.values()]);
  });
  return { kept, next };
}

// Starts the exchange for the signed-in person and waits for its first round. Answers null when
// there is nobody to keep the statistics for; then they stay on the phone.
// `onChange` gets the three lists whenever a read of the server or another tab changed them.
export async function startStatisticsSync({ client, storage = browserStorage(), files = devicePhotoFiles(), page = window, doc = document, now = Date.now, onChange } = {}) {
  if (!client) return null;

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = session?.user?.id;
  if (!userId) return null;

  if (prepareAccountScopedCache(storage, userId)) {
    forgetPhotoUrls();
    await files.clear().catch(() => {});
  }
  await movePicturesOutOfTheList(storage, files);

  let stopped = false;
  let running = null;
  let again = false;
  let lastRead = 0;
  // The photos saved before #204, as the last read of the server named them: the round after
  // that read moves them, so the round the screen waits for only sends and reads.
  let swept = false;
  let earlierPhotos = [];
  const unreadable = new Set();

  async function round() {
    if (!readUnsent(storage).merged) adoptEarlierCache(storage, await loadCloud(client, userId));

    let sendError = null;
    try {
      await sendMeasurements(client, storage, userId);
      await sendPhotos(client, storage, files, userId);
      await sendFavorites(client, storage, userId);
      if (earlierPhotos.length) await moveEarlierPhotos(client, files, userId, earlierPhotos, unreadable, () => !stopped);
    } catch (error) {
      // What could not be sent waits for the next round; the server is still read.
      sendError = error;
    }

    const cloud = await loadCloud(client, userId);
    // A closed screen changes nothing on the phone any more: the screen that is open now reads
    // the server itself, and tells its own person what changed.
    if (stopped) return;
    lastRead = now();
    earlierPhotos = cloud.earlierPhotos.filter((id) => !unreadable.has(id));
    const { kept, next } = withUnsent(storage, cloud);
    const changed = KINDS.filter((kind) => signature[kind](next[kind]) !== signature[kind](kept[kind]));
    changed.forEach((kind) => writeArray(storage, STORAGE_KEY[kind], next[kind]));
    if (changed.length) onChange?.(readStatisticsCache(storage));
    if (sendError) throw sendError;
    await forgetUnusedPictures(storage, files);
    // Nothing waits for the sweep: it goes on by itself once every photo is a file.
    if (!earlierPhotos.length) void sweepOnce(cloud);
  }

  // Once for an opening of the screen and not more often than once a day for a phone.
  async function sweepOnce(cloud) {
    if (swept) return;
    swept = true;
    if (now() - Number(storage.getItem(SWEEP_KEY) || 0) < STRAY_FILE_AGE_MS) return;
    storage.setItem(SWEEP_KEY, String(now()));
    await sweepStrayFiles(client, userId, cloud, now);
  }

  // One round at a time. A change made while a round runs gets its own round right after it.
  function exchange() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        try {
          await round();
        } catch (error) {
          console.error('Unable to sync statistics with cloud:', error);
        }
      } while (again);
    })().finally(() => { running = null; });
    return running;
  }

  function comeBack() {
    if (stopped || doc.visibilityState === 'hidden') return;
    const waits = hasUnsent(readUnsent(storage));
    // A round on its way already reads the server: only an unsent change asks for one more.
    if (running ? waits : waits || now() - lastRead >= REFRESH_QUIET_MS) void exchange();
  }

  // The same app in another tab changed the lists: this one shows them, the other one sends them.
  function otherTab(event) {
    if (stopped || (event.key !== null && !CACHE_KEYS.includes(event.key))) return;
    onChange?.(readStatisticsCache(storage));
  }

  doc.addEventListener('visibilitychange', comeBack);
  page.addEventListener('focus', comeBack);
  page.addEventListener('pageshow', comeBack);
  page.addEventListener('online', comeBack);
  page.addEventListener('storage', otherTab);

  await exchange();
  // The earlier photos get a round of their own: it does not hold the screen.
  if (earlierPhotos.length) void exchange();

  return {
    // Keeps the new list on the phone and sends what changed in it.
    save(kind, next) {
      const saved = saveStatisticsChange(kind, next, storage);
      void exchange();
      return saved;
    },
    // A pull down: send what waits and read the server now.
    refresh: () => exchange(),
    // The screen is closed. A round on its way is finished; unsent changes wait in the note.
    stop() {
      stopped = true;
      doc.removeEventListener('visibilitychange', comeBack);
      page.removeEventListener('focus', comeBack);
      page.removeEventListener('pageshow', comeBack);
      page.removeEventListener('online', comeBack);
      page.removeEventListener('storage', otherTab);
    },
  };
}
