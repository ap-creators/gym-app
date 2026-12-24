// Progress photos on the phone (#204). The pictures themselves are files: on the server they lie
// in Supabase Storage, on the phone in IndexedDB, each under the id of its picture. localStorage
// keeps only what a photo is (its day, angle and where its file lies), never the picture.
//
// The phone keeps a picture for two reasons: a photo added without a network waits here to be
// sent, and a photo that was shown once is not downloaded again.

const DB_NAME = 'gym-app-progress-photos';
const STORE_NAME = 'files';

export const PHOTO_BUCKET = 'progress-photos';

const EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The id of a picture added now: the name of its file on the phone and on the server. */
export const newPhotoFileId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Where the file of a picture lies in the bucket: the person's own folder. */
export const photoPath = (userId, fileId, type) => `${userId}/${fileId}.${EXTENSION[type] || 'jpg'}`;

/** The id of the picture a path leads to. */
export const photoFileId = (path) => String(path || '').split('/').pop().replace(/\.[a-z0-9]+$/i, '');

/** A photo as the app kept it before: «data:image/jpeg;base64,…». Null when it is not a picture. */
export function photoBlobFromDataUrl(dataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
  if (!match) return null;
  try {
    const text = atob(match[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(text.length);
    for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
    return new Blob([bytes], { type: match[1].toLowerCase() });
  } catch {
    return null;
  }
}

/** Pictures kept until the page is closed: for a browser without IndexedDB, and for the tests. */
export function memoryPhotoFiles() {
  const kept = new Map();
  return {
    persistent: false,
    get: async (id) => kept.get(String(id)) ?? null,
    put: async (id, blob) => { kept.set(String(id), blob); },
    delete: async (id) => { kept.delete(String(id)); },
    keys: async () => [...kept.keys()],
    clear: async () => { kept.clear(); },
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open the store of progress photos'));
    request.onblocked = () => reject(new Error('The store of progress photos is held by another tab'));
  });
}

function indexedPhotoFiles() {
  const memory = memoryPhotoFiles();
  // A phone that refuses IndexedDB (a private window of an old browser) keeps the pictures until
  // the page is closed: adding and looking at photos goes on working.
  let broken = false;
  let opening = null;
  const database = () => {
    opening ??= openDatabase().catch((error) => { broken = true; opening = null; throw error; });
    return opening;
  };
  async function run(mode, action, otherwise) {
    if (broken) return otherwise();
    let db;
    try { db = await database(); } catch { return otherwise(); }
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const request = action(transaction.objectStore(STORE_NAME));
      let result;
      request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? new Error('Unable to keep the photo on the phone'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Keeping the photo on the phone was interrupted'));
    });
  }
  return {
    get persistent() { return !broken; },
    get: async (id) => (await run('readonly', (store) => store.get(String(id)), () => memory.get(id))) ?? null,
    put: (id, blob) => run('readwrite', (store) => store.put(blob, String(id)), () => memory.put(id, blob)),
    delete: (id) => run('readwrite', (store) => store.delete(String(id)), () => memory.delete(id)),
    keys: async () => (await run('readonly', (store) => store.getAllKeys(), () => memory.keys())).map(String),
    clear: () => run('readwrite', (store) => store.clear(), () => memory.clear()),
  };
}

let device = null;

/** The pictures this phone keeps. One store for the whole app. */
export function devicePhotoFiles() {
  device ??= typeof indexedDB === 'undefined' ? memoryPhotoFiles() : indexedPhotoFiles();
  return device;
}

// ---- A picture on the screen: the address <img> shows, made once for a picture.
const urls = new Map();
const loading = new Map();

/** The address of a picture that is already known, or '' while it has to be looked for. */
export const knownPhotoUrl = (id) => urls.get(String(id)) || '';

function rememberUrl(id, blob, makeUrl) {
  const key = String(id);
  if (!urls.has(key)) urls.set(key, makeUrl(blob));
  return urls.get(key);
}

/** Keeps a picture the person has just chosen and shows it at once. */
export async function keepPhotoFile(id, blob, { files = devicePhotoFiles(), makeUrl = (file) => URL.createObjectURL(file) } = {}) {
  await files.put(id, blob);
  return rememberUrl(id, blob, makeUrl);
}

/**
 * The address of a photo's picture: from the phone when it is there, else from the bucket, else,
 * for a photo saved before #204 and not moved yet, from its row. One request for one picture,
 * however many places of the screen ask for it; a request that failed is asked again next time.
 */
export function loadPhotoUrl(photo, { client, files = devicePhotoFiles(), makeUrl = (file) => URL.createObjectURL(file) } = {}) {
  const id = String(photo.id);
  if (urls.has(id)) return Promise.resolve(urls.get(id));
  if (loading.has(id)) return loading.get(id);
  const request = (async () => {
    const download = async (path) => {
      const { data, error } = await client.storage.from(PHOTO_BUCKET).download(path);
      if (error) throw error;
      return data;
    };
    let blob = await files.get(id).catch(() => null);
    const kept = Boolean(blob);
    if (!blob && photo.dataUrl) blob = photoBlobFromDataUrl(photo.dataUrl);
    if (!blob && photo.path && client) blob = await download(photo.path);
    if (!blob && photo.rowId && client) {
      const { data, error } = await client.from('user_statistics_photos').select('image_data, image_path').eq('id', photo.rowId).maybeSingle();
      if (error) throw error;
      blob = photoBlobFromDataUrl(data?.image_data);
      // The photo was moved to the bucket after this phone read the list of photos.
      if (!blob && data?.image_path) blob = await download(data.image_path);
    }
    if (blob && !kept) await files.put(id, blob).catch(() => {});
    if (!blob) throw new Error('The picture of the photo is neither on the phone nor on the server');
    return rememberUrl(id, blob, makeUrl);
  })().finally(() => { loading.delete(id); });
  loading.set(id, request);
  return request;
}

/** Another person signed in on this phone: the addresses of the pictures shown before are let go. */
export function forgetPhotoUrls({ release = (url) => URL.revokeObjectURL(url) } = {}) {
  urls.forEach((url) => { try { release(url); } catch { /* an address that is not a blob */ } });
  urls.clear();
}
