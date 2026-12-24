// Statistics on several devices (#205): measurements, progress photos and hearts live on the
// phone and on the server. Nothing here runs on a timer. A change made on this phone is sent at
// once, one record at a time; what other devices did is read when the screen opens, when the
// person comes back to the app, when the network returns and on a pull down.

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

// What makes a record another record: a photo taken anew for the same day and angle is a change,
// the id the server gave it is not.
const recordContent = {
  measurements: (item) => stable(item),
  photos: (item) => item.dataUrl,
  favorites: () => '',
};

function photoSignature(items) {
  return stable(normalizePhotos(items).map((item) => ({ date: item.date, angle: item.angle, dataUrl: item.dataUrl })));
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

function prepareAccountScopedCache(storage, userId) {
  const owner = storage.getItem(CACHE_OWNER_KEY);
  if (owner && owner !== userId) {
    storage.removeItem(MEASUREMENTS_KEY);
    storage.removeItem(PHOTOS_KEY);
    storage.removeItem(FAVORITES_KEY);
    // Another person's unsent changes must never reach this account.
    writeUnsent(storage, emptyUnsent(true));
  }
  storage.setItem(CACHE_OWNER_KEY, userId);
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

function photoFromRow(row) {
  return {
    id: row.id,
    date: row.taken_on,
    angle: row.angle,
    dataUrl: row.image_data,
  };
}

async function loadCloud(client, userId) {
  const [measurementsResult, photosResult, preferencesResult] = await Promise.all([
    client.from('user_statistics_measurements')
      .select('id, client_id, measured_on, weight, waist, chest, glutes, thighs, arm, shoulders, neck, calf, forearm')
      .eq('user_id', userId)
      .order('measured_on', { ascending: true }),
    client.from('user_statistics_photos')
      .select('id, taken_on, angle, image_data')
      .eq('user_id', userId)
      .order('taken_on', { ascending: false }),
    client.from('user_statistics_preferences')
      .select('favorites')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  if (measurementsResult.error) throw measurementsResult.error;
  if (photosResult.error) throw photosResult.error;
  if (preferencesResult.error) throw preferencesResult.error;

  return {
    measurements: normalizeMeasurements((measurementsResult.data || []).map(measurementFromRow)),
    photos: normalizePhotos((photosResult.data || []).map(photoFromRow)),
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

async function sendPhotos(client, storage, userId) {
  const { entries, puts, deletes } = waiting(storage, 'photos');
  if (!entries.length) return;
  for (const key of deletes) {
    const [date, angle] = key.split('|');
    check(await client.from('user_statistics_photos').delete().eq('user_id', userId).eq('taken_on', date).eq('angle', angle));
  }
  if (puts.length) {
    const payload = puts.map((item) => ({ user_id: userId, taken_on: item.date, angle: item.angle, image_data: item.dataUrl }));
    check(await client.from('user_statistics_photos').upsert(payload, { onConflict: 'user_id,taken_on,angle' }));
  }
  settle(storage, 'photos', entries);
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
export async function startStatisticsSync({ client, storage = browserStorage(), page = window, doc = document, now = Date.now, onChange } = {}) {
  if (!client) return null;

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = session?.user?.id;
  if (!userId) return null;

  prepareAccountScopedCache(storage, userId);

  let stopped = false;
  let running = null;
  let again = false;
  let lastRead = 0;

  async function round() {
    if (!readUnsent(storage).merged) adoptEarlierCache(storage, await loadCloud(client, userId));

    let sendError = null;
    try {
      await sendMeasurements(client, storage, userId);
      await sendPhotos(client, storage, userId);
      await sendFavorites(client, storage, userId);
    } catch (error) {
      // What could not be sent waits for the next round; the server is still read.
      sendError = error;
    }

    const cloud = await loadCloud(client, userId);
    lastRead = now();
    const { kept, next } = withUnsent(storage, cloud);
    const changed = KINDS.filter((kind) => signature[kind](next[kind]) !== signature[kind](kept[kind]));
    changed.forEach((kind) => writeArray(storage, STORAGE_KEY[kind], next[kind]));
    if (changed.length && !stopped) onChange?.(readStatisticsCache(storage));
    if (sendError) throw sendError;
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
