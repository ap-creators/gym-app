// Issue #204: progress photos are files in Supabase Storage. The database keeps a row a photo
// with the place of its file; localStorage keeps no picture; nobody but the owner reaches a file.
// The exchange itself (sending, the photos saved before, two phones) is walked in
// tests/statistics-cloud-sync.mjs; here are the rules of the server, on the tester's copy of it,
// the helpers of the phone, and what the sources must keep saying.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { forgetPhotoUrls, keepPhotoFile, knownPhotoUrl, loadPhotoUrl, memoryPhotoFiles, newPhotoFileId, photoBlobFromDataUrl, photoFileId, photoPath, PHOTO_BUCKET } from '../src/lib/progressPhotoFiles.js';
import { createBackend } from './smoke/backend.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ---- 1. The server: the bucket, its rules, the rows.
const backend = await createBackend();
assert.deepEqual(backend.problems, [], 'the migration applies to the copy of the server');
const ask = (userId, request) => backend.handle(userId, request);
const secret = () => randomBytes(9).toString('base64url');
const signUp = async (name) => (await ask(null, { kind: 'auth', action: 'signUp', email: `${name}@photos.test`, password: secret(), data: { display_name: name } })).data.user.id;
const anna = await signUp('anna');
const boris = await signUp('boris');

const [bucket] = await backend.rows('select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1', [PHOTO_BUCKET]);
assert.deepEqual(bucket, { public: false, file_size_limit: 5242880, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] }, 'the bucket is private and takes pictures only');

const file = (userId, action, more = {}) => ask(userId, { kind: 'storage', action, bucket: PHOTO_BUCKET, ...more });
const put = (userId, path, more = {}) => file(userId, 'upload', { path, base64: Buffer.from('a picture').toString('base64'), contentType: 'image/jpeg', ...more });
const annas = photoPath(anna, 'front-1', 'image/jpeg');
assert.equal(annas, `${anna}/front-1.jpg`);
assert.equal((await put(anna, annas)).error, null, 'a person puts a photo into their own folder');
assert.equal((await put(anna, annas)).error.statusCode, '409', 'a file is not overwritten by chance');
assert.equal((await put(anna, annas, { upsert: true })).error, null, 'and is sent again on purpose');
assert.equal((await put(anna, `${anna}/notes.txt`, { contentType: 'text/plain' })).error.statusCode, '415', 'only pictures');
assert.equal((await put(anna, `${anna}/huge.jpg`, { base64: Buffer.alloc(5242881).toString('base64') })).error.statusCode, '413', 'not above five megabytes');

// Another person: no link, no list, no file put beside, no removal.
assert.equal((await put(boris, `${anna}/planted.jpg`)).error.statusCode, '403', 'not into the folder of another person');
assert.equal((await file(boris, 'sign', { path: annas })).error.statusCode, '404', 'another person gets no link to the photo');
assert.deepEqual((await file(boris, 'list', { prefix: anna })).data, [], 'does not see the folder');
assert.deepEqual((await file(boris, 'remove', { paths: [annas] })).data, [], 'removes nothing');
assert.equal((await file(boris, 'copy', { path: annas, to: `${boris}/copy.jpg` })).error.statusCode, '404', 'and copies nothing to themselves');
// Somebody who is not signed in has no rule at all.
assert.ok((await file(null, 'sign', { path: annas })).error, 'no link without an account');
assert.ok((await put(null, `${anna}/anonymous.jpg`)).error, 'no file without an account');
// The owner still has the file.
assert.match((await file(anna, 'sign', { path: annas })).data.signedUrl, /progress-photos/);
assert.deepEqual((await file(anna, 'list', { prefix: anna })).data.map((item) => item.name), ['front-1.jpg']);
assert.equal(backend.file(`${PHOTO_BUCKET}/${annas}`).bytes.toString(), 'a picture');

// The rows: a photo has its picture or the place of its file, and the file lies in the folder of
// the person the row belongs to.
const row = (userId, values) => ask(userId, { kind: 'query', table: 'user_statistics_photos', action: 'upsert', values: { user_id: userId, taken_on: '2026-12-01', ...values }, onConflict: 'user_id,taken_on,angle', select: 'angle, image_path, image_data', single: 'single' });
assert.deepEqual((await row(anna, { angle: 'front', image_path: annas, image_data: null })).data, { angle: 'front', image_path: annas, image_data: null });
assert.ok((await row(anna, { angle: 'back', image_path: null, image_data: null })).error, 'a row without a picture is refused');
assert.ok((await row(boris, { angle: 'front', image_path: annas, image_data: null })).error, 'a row cannot name the file of another person');
assert.ok((await row(boris, { angle: 'front', image_path: `${anna}x/front.jpg`, image_data: null })).error, 'nor a folder that only starts like one\'s own');
// The app from before #204 writes the picture as text: it still can, and its row is moved later.
assert.equal((await row(boris, { angle: 'side', image_data: 'data:image/jpeg;base64,AAAA' })).error, null);
const rowsOf = async (userId) => (await ask(userId, { kind: 'query', table: 'user_statistics_photos', action: 'select', select: 'angle, image_path', order: [{ column: 'angle', ascending: true }] })).data;
assert.deepEqual(await rowsOf(anna), [{ angle: 'front', image_path: annas }], 'a person reads their own photos');
assert.deepEqual(await rowsOf(boris), [{ angle: 'side', image_path: null }], 'and not the photos of another person');
// Which rows are from before #204, the way the app asks.
const earlier = await ask(boris, { kind: 'query', table: 'user_statistics_photos', action: 'select', select: 'id', filters: [{ column: 'user_id', op: 'eq', value: boris }, { column: 'image_data', op: 'is', value: null, negate: true }] });
assert.equal(earlier.data.length, 1);

// The account is deleted: the photos go with it, the files of another person stay.
assert.equal((await put(boris, photoPath(boris, 'side-1', 'image/jpeg'))).error, null);
assert.equal((await ask(anna, { kind: 'auth', action: 'deleteUser' })).error, null);
assert.equal(backend.file(`${PHOTO_BUCKET}/${annas}`), null, 'the file of a deleted account is removed');
assert.deepEqual(await backend.rows('select name from storage.objects where bucket_id = $1', [PHOTO_BUCKET]), [{ name: `${boris}/side-1.jpg` }]);
assert.deepEqual(await backend.rows('select count(*)::int as left from user_statistics_photos where user_id = $1', [anna]), [{ left: 0 }]);
backend.takeRefusals();
await backend.close();

// ---- 2. The phone: the names of files, the pictures the app kept before, one request a picture.
assert.match(newPhotoFileId(), /^[a-z0-9]+-[a-z0-9]+$/);
assert.notEqual(newPhotoFileId(), newPhotoFileId());
for (const [type, extension] of [['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['', 'jpg']]) {
  const path = photoPath('user-1', 'abc-123', type);
  assert.equal(path, `user-1/abc-123.${extension}`);
  assert.equal(photoFileId(path), 'abc-123', 'a path leads back to its picture');
}
const jpeg = photoBlobFromDataUrl(`data:image/jpeg;base64,${Buffer.from('picture bytes').toString('base64')}`);
assert.deepEqual([jpeg.type, await jpeg.text()], ['image/jpeg', 'picture bytes']);
for (const notAPicture of ['', null, 'data:one', 'data:text/html;base64,AAAA', 'data:image/jpeg;base64,%%%', 'https://example.test/a.jpg']) {
  assert.equal(photoBlobFromDataUrl(notAPicture), null, `«${notAPicture}» is not a picture`);
}

{
  const files = memoryPhotoFiles();
  assert.equal(files.persistent, false);
  await files.put('a', jpeg);
  assert.deepEqual([await files.keys(), await (await files.get('a')).text(), await files.get('none')], [['a'], 'picture bytes', null]);
  await files.delete('a');
  assert.deepEqual(await files.keys(), []);
}
{
  // A picture is asked for once, however many places of the screen show it; a request that
  // failed is asked again; the picture stays on the phone after it came.
  forgetPhotoUrls({ release: () => {} });
  const files = memoryPhotoFiles();
  let downloads = 0;
  let network = false;
  const client = {
    storage: { from: (name) => { assert.equal(name, 'progress-photos'); return { download: async (path) => { downloads += 1; return network ? { data: new Blob([`file ${path}`], { type: 'image/jpeg' }), error: null } : { data: null, error: new Error('Failed to fetch') }; } }; } },
    from: () => { throw new Error('a photo that has a file is not read from its row'); },
  };
  const photo = { id: 'pic-1', date: '2026-12-01', angle: 'front', path: 'user-1/pic-1.jpg' };
  const made = [];
  const options = { client, files, makeUrl: (blob) => { made.push(blob); return `blob:${made.length}`; } };
  assert.equal(knownPhotoUrl('pic-1'), '');
  await assert.rejects(loadPhotoUrl(photo, options), /Failed to fetch/);
  network = true;
  const [first, second] = await Promise.all([loadPhotoUrl(photo, options), loadPhotoUrl(photo, options)]);
  assert.deepEqual([first, second, downloads, made.length], ['blob:1', 'blob:1', 2, 1], 'two places, one request, one address');
  assert.equal(knownPhotoUrl('pic-1'), 'blob:1');
  assert.equal(await (await files.get('pic-1')).text(), 'file user-1/pic-1.jpg', 'the phone keeps the picture it has shown');
  // The page is opened again: the picture comes from the phone.
  forgetPhotoUrls({ release: () => {} });
  network = false;
  assert.equal(await loadPhotoUrl(photo, options), 'blob:2');
  assert.equal(downloads, 2);
  // A picture the person has just chosen is shown at once.
  assert.equal(await keepPhotoFile('fresh', jpeg, options), 'blob:3');
  assert.equal(knownPhotoUrl('fresh'), 'blob:3');
  assert.equal(await loadPhotoUrl({ id: 'fresh' }, options), 'blob:3');
  // A photo saved before #204 comes from its row; one that was moved meanwhile, from its file.
  const rows = { 'row-1': { image_data: `data:image/jpeg;base64,${Buffer.from('from the row').toString('base64')}`, image_path: null }, 'row-2': { image_data: null, image_path: 'user-1/moved.jpg' } };
  let asked = '';
  const earlier = { ...client, from: (table) => { assert.equal(table, 'user_statistics_photos'); return { select: (columns) => { assert.equal(columns, 'image_data, image_path'); return { eq: (column, id) => { asked = `${column} ${id}`; return { maybeSingle: async () => ({ data: rows[id] ?? null, error: null }) }; } }; } }; } };
  network = true;
  for (const [id, text] of [['row-1', 'from the row'], ['row-2', 'file user-1/moved.jpg']]) {
    await loadPhotoUrl({ id, rowId: id }, { ...options, client: earlier });
    assert.equal(asked, `id ${id}`, 'one row a request');
    assert.equal(await made.at(-1).text(), text);
    assert.equal(await (await files.get(id)).text(), text);
  }
  await assert.rejects(loadPhotoUrl({ id: 'row-3', rowId: 'row-3' }, { ...options, client: earlier }), /neither on the phone nor on the server/);
  // A photo with nothing behind it fails instead of showing an empty frame.
  await assert.rejects(loadPhotoUrl({ id: 'nothing' }, options), /neither on the phone nor on the server/);
}

// ---- 3. What the sources keep saying.
const migration = read('supabase/migrations/20261224180000_progress_photos_storage.sql');
assert.match(migration, /values \(\s*'progress-photos',\s*'progress-photos',\s*false,/);
for (const action of ['select', 'insert', 'update', 'delete']) {
  assert.match(migration, new RegExp(`create policy "progress_photos_${action}_own" on storage\\.objects\\s+for ${action} to authenticated`));
}
assert.equal(migration.match(/\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/g).length, 5, 'every rule is bound to the folder of the person');
assert.doesNotMatch(migration, /to (anon|public)\b/, 'no rule for somebody who is not signed in');
assert.doesNotMatch(migration, /drop column|delete from|truncate|update public\.user_statistics_photos/i, 'the migration removes no photo: the rows saved before are moved by the app of their owner');
assert.match(migration, /add column if not exists image_path text;/);
assert.match(migration, /alter column image_data drop not null;/);

const sync = read('src/lib/statisticsCloudSync.js');
assert.match(sync, /\.select\('id, taken_on, angle, image_path', \{ count: 'exact' \}\)/, 'the list of photos is read without the pictures');
assert.doesNotMatch(sync, /select\('[^']*image_data[^']*'[^)]*\)\s*\.eq\('user_id', userId\)\s*\.(order|in|range)/, 'never all the pictures in one request');
assert.match(sync, /\.select\('id, image_path, image_data'\)\.eq\('user_id', userId\)\.eq\('id', id\)\.maybeSingle\(\)/, 'an earlier photo is read a row at a time');
assert.equal(sync.match(/image_data: /g).length, 2, 'the app writes image_data only to clear it');
assert.equal(sync.match(/image_data: null/g).length, 2);
assert.doesNotMatch(sync, /toDataURL|readAsDataURL/);

const view = read('src/components/statistics/PhotosView.jsx');
assert.match(view, /canvas\.toBlob\(\(blob\) => \(blob \? resolve\(blob\) : reject\(new Error\('The browser made no picture'\)\)\), 'image\/jpeg', \.72\)/, 'a chosen photo becomes a JPEG file');
assert.match(view, /const nextPhoto = \{ id: newPhotoFileId\(\), date: photoDate, angle \}; await keepPhotoFile\(nextPhoto\.id, picture\);/, 'the file is kept before the list knows the photo');
assert.doesNotMatch(view, /dataUrl|toDataURL/, 'the screen holds no picture as text');
assert.equal(view.match(/<ProgressPhoto key=\{photo\.id\} photo=\{photo\}/g).length, 2, 'the day being filled and «Сравнение» show photos the same way');

const photo = read('src/components/statistics/ProgressPhoto.jsx');
assert.match(photo, /if \(src\) return <img src=\{src\} alt=\{alt\} \/>;/);
assert.match(photo, /<span className="statistics-photo-failed">Не загрузилось<\/span>/);
assert.match(photo, /<span className="statistics-photo-loading" role="status" aria-label=\{`Загружаем фото: \$\{alt\}`\} \/>/);
assert.match(photo, /window\.addEventListener\('online', again\);\s*document\.addEventListener\('visibilitychange', again\);/, 'a photo that did not come is asked for again when the network returns');
assert.match(photo, /window\.removeEventListener\('online', again\);\s*document\.removeEventListener\('visibilitychange', again\);/);

const css = read('src/styles/statistics.css');
const waiting = css.slice(css.indexOf('/* #204'));
assert.match(waiting, /font-size: var\(--text-caption\);/);
assert.match(waiting, /aspect-ratio: 4 \/ 5;/, 'the place keeps the shape of the picture');
assert.match(waiting, /@media \(prefers-reduced-motion: reduce\) \{\s*\.statistics-phone \.statistics-photo-loading \{ animation: none; \}/);
// The sheet of the screen is in the list of the app (#210); the screen itself imports no sheet.
assert.notEqual(css.indexOf('/* #204'), -1, 'the rules of a waiting photo are in the sheet of «Статистика»');
assert.ok(read('src/styles/index.js').includes("import './statistics.css';"));
assert.ok(!existsSync(new URL('../src/components/StatisticsScreen.styles.js', import.meta.url)));
assert.doesNotMatch(read('src/components/StatisticsScreen.jsx') + read('src/components/statistics/PhotosView.jsx'), /\.css['"]/);

assert.match(read('supabase/functions/delete-account/index.ts'), /const USER_STORAGE_BUCKETS = \[[^\]]*"progress-photos"[^\]]*\];/, 'the photos go with a deleted account');

console.log('progress photos in Supabase Storage: ok');
