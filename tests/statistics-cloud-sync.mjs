// Statistics on several devices without polling (#205) and without losing changes (#324).
// Two «phones» of one person talk to one in-memory server through the real sync module.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { forgetPhotoUrls, loadPhotoUrl, memoryPhotoFiles, photoFileId } from '../src/lib/progressPhotoFiles.js';
import { readStatisticsCache, saveStatisticsChange, startStatisticsSync } from '../src/lib/statisticsCloudSync.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const source = read('src/lib/statisticsCloudSync.js');
const screen = read('src/components/StatisticsScreen.jsx');

// 1. No timers anywhere in the exchange: neither the module nor the screen asks on a clock.
for (const [name, text] of [['the sync module', source], ['the screen', screen]]) {
  assert.doesNotMatch(text, /setInterval|setTimeout|_POLL_MS/, `${name} has no polling timer`);
}
for (const event of ['visibilitychange', 'focus', 'pageshow', 'online', 'storage']) {
  assert.match(source, new RegExp(`addEventListener\\('${event}'`), `the exchange follows the «${event}» event`);
  assert.match(source, new RegExp(`removeEventListener\\('${event}'`), `«${event}» is let go when the screen closes`);
}
// The screen is one component: the wrapper and the numbered version are gone (#211).
for (const gone of ['src/components/StatisticsScreenCloud.jsx', 'src/components/StatisticsScreenV3.jsx']) {
  assert.ok(!fs.existsSync(new URL(`../${gone}`, import.meta.url)), `${gone} is gone`);
}
assert.match(screen, /export function StatisticsScreen\(\{ refreshKey = 0 \}\)/);
assert.doesNotMatch(screen, /export \{[^}]*\} from/, 'the screen file does not re-export another screen');
assert.doesNotMatch(screen, /key=\{version\}/, 'the screen is not built anew when another device saved something');
assert.match(screen, /if \(refreshKey\) void sync\.current\?\.refresh\(\)/, 'a pull down reads the server (#323)');

// --- An in-memory server that answers like the three statistics tables. ---
function server() {
  const tables = { user_statistics_measurements: [], user_statistics_photos: [], user_statistics_preferences: [] };
  // The bucket: a path → the file and the moment it was put. `clock` is the time of the server.
  const cloud = { tables, files: new Map(), clock: 1_000_000, refuse: null };
  let nextId = 1;
  function connect(userId) {
    // `requests` counts the questions to the tables, `files` lists what was done in the bucket.
    const link = { offline: false, requests: 0, files: [] };
    const failed = { data: null, error: new Error('Failed to fetch') };
    const mine = (name) => String(name).startsWith(`${userId}/`);
    const bucket = (name) => {
      assert.equal(name, 'progress-photos');
      const act = (what, target, run) => Promise.resolve().then(() => {
        if (link.offline) return failed;
        link.files.push(`${what} ${[].concat(target).map((item) => String(item).split('/').pop()).join(',')}`);
        return run();
      });
      return {
        upload: (name, blob, options = {}) => act('upload', name, () => {
          if (cloud.refuse?.('files', { op: 'upload' })) return { data: null, error: Object.assign(new Error('the storage refused'), { statusCode: '500' }) };
          if (!mine(name)) return { data: null, error: Object.assign(new Error('new row violates row-level security policy'), { statusCode: '403' }) };
          if (cloud.files.has(name) && !options.upsert) return { data: null, error: Object.assign(new Error('The resource already exists'), { statusCode: '409' }) };
          assert.ok(blob instanceof Blob && blob.size > 0, 'a file is sent, not text');
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(options.contentType)) return { data: null, error: Object.assign(new Error(`mime type ${options.contentType} is not supported`), { statusCode: '415' }) };
          assert.equal(options.contentType, blob.type);
          cloud.files.set(name, { blob, at: cloud.files.get(name)?.at ?? cloud.clock });
          return { data: { path: name }, error: null };
        }),
        download: (name) => act('download', name, () => (mine(name) && cloud.files.has(name)
          ? { data: cloud.files.get(name).blob, error: null }
          : { data: null, error: Object.assign(new Error('Object not found'), { statusCode: '404' }) })),
        remove: (names) => act('remove', names, () => {
          const gone = names.filter((name) => mine(name) && cloud.files.delete(name));
          return { data: gone.map((name) => ({ name })), error: null };
        }),
        list: (folder) => act('list', folder, () => ({
          data: folder === userId ? [...cloud.files].filter(([name]) => mine(name)).map(([name, file]) => ({ id: `object-${name}`, name: name.split('/').pop(), created_at: new Date(file.at).toISOString() })) : [],
          error: null,
        })),
      };
    };
    function from(table) {
      const q = { op: 'select', filters: [], rows: null, conflict: null, single: false };
      const api = {
        select(columns, options) { q.count = options?.count === 'exact'; return api; },
        order: () => api,
        range(from, to) { q.range = [from, to]; return api; },
        eq(column, value) { q.filters.push((row) => String(row[column]) === String(value)); return api; },
        in(column, values) { q.filters.push((row) => values.includes(row[column])); return api; },
        not(column, op, value) { assert.deepEqual([op, value], ['is', null]); q.filters.push((row) => row[column] != null); return api; },
        delete() { q.op = 'delete'; return api; },
        update(values) { q.op = 'update'; q.rows = values; return api; },
        upsert(payload, { onConflict }) { q.op = 'upsert'; q.rows = [].concat(payload); q.conflict = onConflict.split(','); return api; },
        maybeSingle() { q.single = true; return api; },
        then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
      };
      function run() {
        link.requests += 1;
        if (link.offline) return failed;
        if (cloud.refuse?.(table, q)) return { data: null, error: new Error('the server refused') };
        const matches = (row) => q.filters.every((filter) => filter(row));
        if (q.op === 'update') {
          const updated = tables[table].filter(matches);
          updated.forEach((row) => Object.assign(row, q.rows));
          return { data: updated.map((row) => ({ ...row })), error: null };
        }
        if (q.op === 'delete') {
          tables[table] = tables[table].filter((row) => !matches(row));
          return { data: null, error: null };
        }
        if (q.op === 'upsert') {
          q.rows.forEach((row) => {
            const same = tables[table].find((kept) => q.conflict.every((column) => String(kept[column]) === String(row[column])));
            if (same) Object.assign(same, row);
            else tables[table].push({ id: `row-${nextId++}`, ...row });
          });
          return { data: null, error: null };
        }
        const rows = tables[table].filter(matches).map((row) => ({ ...row }));
        if (q.single) return { data: rows[0] ?? null, error: null };
        // A page: what was asked for, and never more rows than the server gives a request.
        const [from, to] = q.range || [0, Infinity];
        return { data: rows.slice(from, Math.min(to + 1, from + (cloud.pageRows || Infinity))), error: null, count: q.count ? rows.length : null };
      }
      return api;
    }
    link.client = { auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) }, from, storage: { from: bucket } };
    return link;
  }
  return Object.assign(cloud, { connect });
}

function memory(initial = {}) {
  const kept = new Map(Object.entries(initial));
  return { getItem: (key) => (kept.has(key) ? kept.get(key) : null), setItem: (key, value) => { kept.set(key, String(value)); }, removeItem: (key) => { kept.delete(key); }, kept };
}

// A phone: its own memory, its own link to the server, its own page events and clock.
function phone(cloud, userId = 'anna', storage = memory(), files = memoryPhotoFiles()) {
  const link = cloud.connect(userId);
  const device = {
    link, storage, files, page: new EventTarget(), doc: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    clock: 1_000_000, changes: [], sync: null,
    cache: () => readStatisticsCache(storage),
    ids: () => readStatisticsCache(storage).measurements.map((item) => item.id),
    async open() {
      device.sync = await startStatisticsSync({ client: link.client, storage, files, page: device.page, doc: device.doc, now: () => device.clock, onChange: (next) => device.changes.push(next) });
      return device;
    },
    // The person chooses a picture for a day and an angle, as «Фото» does: the file first, the list after.
    async addPhoto(id, date, angle, picture) {
      await files.put(id, jpeg(picture));
      device.sync.save('photos', [{ id, date, angle }, ...device.cache().photos.filter((photo) => !(photo.date === date && photo.angle === angle))]);
      await device.sync.refresh();
    },
    // What «Фото» draws for a photo: the text of its picture.
    async shows(photo) {
      forgetPhotoUrls({ release: () => {} });
      const seen = [];
      await loadPhotoUrl(photo, { client: link.client, files, makeUrl: (blob) => { seen.push(blob); return 'blob:shown'; } });
      return seen[0].text();
    },
    close() { device.sync.stop(); },
    // The person comes back to the app some minutes later; the round it starts is awaited.
    async comeBack(event = 'focus') {
      device.clock += 60_000;
      (event === 'visibilitychange' ? device.doc : device.page).dispatchEvent(new Event(event));
      await device.sync.refresh();
    },
  };
  return device;
}

const jpeg = (picture) => new Blob([picture], { type: 'image/jpeg' });
const asDataUrl = (picture) => `data:image/jpeg;base64,${Buffer.from(picture).toString('base64')}`;
// The bucket and the table as a person would describe them.
const filesOf = async (cloud) => Promise.all([...cloud.files].map(async ([name, file]) => `${name.split('/')[0]}: ${await file.blob.text()}`)).then((list) => list.sort());
const photoRows = (cloud) => cloud.tables.user_statistics_photos.map((row) => `${row.taken_on} ${row.angle} ${row.image_data ? 'text' : 'file'}`).sort();
const quiet = async (run) => { const real = console.error; console.error = () => {}; try { return await run(); } finally { console.error = real; } };
const measurement = (id, date, weight) => ({ id, date, weight, waist: null, chest: null, glutes: null, thighs: null, arm: null, shoulders: null, neck: null, calf: null, forearm: null });
const serverIds = (cloud) => cloud.tables.user_statistics_measurements.map((row) => row.client_id).sort();
const idle = async () => { for (let turn = 0; turn < 30; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

// 2. A measurement saved on one phone reaches the other when its person comes back to the app,
//    by each of the events of a return, and nothing is asked in between.
{
  const cloud = server();
  const first = await phone(cloud).open();
  const second = await phone(cloud).open();
  first.sync.save('measurements', [measurement('m1', '2026-12-01', 61.3)]);
  await first.sync.refresh();
  assert.deepEqual(serverIds(cloud), ['m1'], 'the measurement is on the server at once');
  const asked = second.link.requests;
  await idle();
  assert.equal(second.link.requests, asked, 'an untouched phone asks the server nothing');
  assert.deepEqual(second.ids(), [], 'so it does not have the measurement yet');
  await second.comeBack('visibilitychange');
  assert.deepEqual(second.ids(), ['m1'], 'coming back to the app brings the measurement');
  assert.deepEqual(second.changes.at(-1).measurements.map((item) => item.weight), [61.3], 'and the screen is told');
  for (const [index, event] of ['focus', 'pageshow', 'online'].entries()) {
    first.sync.save('measurements', [...first.cache().measurements, measurement(`e${index}`, '2026-12-02', 62)]);
    await first.sync.refresh();
    await second.comeBack(event);
    assert.ok(second.ids().includes(`e${index}`), `«${event}» brings what another phone saved`);
  }
  // A hidden page does not ask; events that come together are served by one read.
  second.doc.visibilityState = 'hidden';
  const before = second.link.requests;
  second.clock += 60_000;
  second.doc.dispatchEvent(new Event('visibilitychange'));
  await idle();
  assert.equal(second.link.requests, before, 'a page that went to the background asks nothing');
  second.doc.visibilityState = 'visible';
  second.doc.dispatchEvent(new Event('visibilitychange'));
  second.page.dispatchEvent(new Event('focus'));
  second.page.dispatchEvent(new Event('pageshow'));
  await idle();
  assert.equal(second.link.requests - before, 4, 'one read of the three tables (the photos: the list and which of them are from before #204) for a return that fires three events');
  // A closed screen listens to nothing.
  second.close();
  const closedAt = second.link.requests;
  second.clock += 60_000;
  second.page.dispatchEvent(new Event('focus'));
  await idle();
  assert.equal(second.link.requests, closedAt, 'a closed screen asks nothing');
}

// 3. #324: what was deleted on one phone does not come back from the memory of the other.
{
  const cloud = server();
  const first = await phone(cloud).open();
  first.sync.save('measurements', [measurement('m1', '2026-12-01', 61.3)]);
  await first.sync.refresh();
  const second = await phone(cloud).open();
  assert.deepEqual(second.ids(), ['m1']);
  second.close();
  first.sync.save('measurements', []);
  await first.sync.refresh();
  assert.deepEqual(serverIds(cloud), [], 'deleted on the server');
  await second.open();
  assert.deepEqual(serverIds(cloud), [], 'the second phone does not send the deleted measurement back');
  assert.deepEqual(second.ids(), [], 'and forgets it');
}

// 4. #324: two phones save a measurement each without having read the other's: both stay.
{
  const cloud = server();
  const first = await phone(cloud).open();
  const second = await phone(cloud).open();
  first.sync.save('measurements', [measurement('a71', '2026-12-03', 71)]);
  second.sync.save('measurements', [measurement('b72', '2026-12-03', 72)]);
  await Promise.all([first.sync.refresh(), second.sync.refresh()]);
  assert.deepEqual(serverIds(cloud), ['a71', 'b72'], 'both measurements are on the server');
  await first.comeBack();
  await second.comeBack();
  assert.deepEqual(first.ids(), ['a71', 'b72']);
  assert.deepEqual(second.ids(), ['a71', 'b72']);
}

// 5. Without a network a change is kept, shown, and sent when the network is back, even after
//    the app was closed; a read that fails in between undoes nothing.
{
  const cloud = server();
  const first = await phone(cloud).open();
  first.sync.save('measurements', [measurement('kept', '2026-12-01', 60)]);
  await first.sync.refresh();
  first.link.offline = true;
  const realError = console.error;
  console.error = () => {};
  first.sync.save('measurements', [...first.cache().measurements, measurement('typed-offline', '2026-12-04', 59)]);
  first.sync.save('favorites', ['workouts.volume']);
  await first.sync.refresh();
  await first.comeBack();
  assert.deepEqual(first.ids(), ['kept', 'typed-offline'], 'the phone still shows what was typed');
  assert.deepEqual(serverIds(cloud), ['kept'], 'the server has not got it yet');
  first.close();
  console.error = realError;
  first.link.offline = false;
  await first.open();
  assert.deepEqual(serverIds(cloud), ['kept', 'typed-offline'], 'sent when the app is opened with a network');
  assert.deepEqual(cloud.tables.user_statistics_preferences[0].favorites, ['workouts.volume']);
  assert.deepEqual(first.ids(), ['kept', 'typed-offline']);
  // A deletion made without a network is not undone by the next read either.
  first.link.offline = true;
  console.error = () => {};
  first.sync.save('measurements', first.cache().measurements.filter((item) => item.id !== 'kept'));
  await first.sync.refresh();
  console.error = realError;
  first.link.offline = false;
  await first.comeBack('online');
  assert.deepEqual(serverIds(cloud), ['typed-offline']);
  assert.deepEqual(first.ids(), ['typed-offline']);
}

// 6. A heart set on a phone that has not read the other phone's heart yet does not take that
//    one off; a heart taken off stays off.
{
  const cloud = server();
  const first = await phone(cloud).open();
  const second = await phone(cloud).open();
  first.sync.save('favorites', ['workouts.count']);
  await first.sync.refresh();
  assert.deepEqual(second.cache().favorites, [], 'the second phone has not read the first heart');
  second.sync.save('favorites', ['measurements.weight']);
  await second.sync.refresh();
  assert.deepEqual(cloud.tables.user_statistics_preferences[0].favorites, ['measurements.weight', 'workouts.count']);
  await first.comeBack();
  assert.deepEqual(first.cache().favorites, ['measurements.weight', 'workouts.count']);
  first.sync.save('favorites', ['measurements.weight']);
  await first.sync.refresh();
  await second.comeBack();
  assert.deepEqual(second.cache().favorites, ['measurements.weight']);
}

// 7. #204: a photo is a file in the bucket and a row that says where the file lies. Photos are
//    known by their day and angle: a new picture replaces the old one and its file, a deleted
//    one goes away with its file, the rest is not sent again.
{
  const cloud = server();
  const first = await phone(cloud).open();
  const second = await phone(cloud).open();
  await first.addPhoto('p1', '2026-12-01', 'front', 'one');
  await first.addPhoto('p2', '2026-12-01', 'side', 'side');
  assert.deepEqual(await filesOf(cloud), ['anna: one', 'anna: side'], 'the pictures are files in the folder of the person');
  assert.deepEqual(cloud.tables.user_statistics_photos.map((row) => [row.angle, row.image_path, row.image_data]).sort(), [['front', 'anna/p1.jpg', null], ['side', 'anna/p2.jpg', null]], 'a row keeps the place of the file and no picture');
  assert.deepEqual(first.link.files.filter((line) => line.startsWith('upload')), ['upload p1.jpg', 'upload p2.jpg'], 'the first photo is not sent again with the second');
  await second.comeBack();
  assert.deepEqual(second.cache().photos, [{ id: 'p1', date: '2026-12-01', angle: 'front', path: 'anna/p1.jpg' }, { id: 'p2', date: '2026-12-01', angle: 'side', path: 'anna/p2.jpg' }], 'the other phone knows the photos');
  // Nothing of a picture is in localStorage on either phone.
  for (const device of [first, second]) {
    const kept = [...device.storage.kept.values()].join('');
    assert.doesNotMatch(kept, /data:|dataUrl/, 'localStorage keeps no picture');
    assert.ok(kept.length < 1000, 'and stays small');
  }
  // The other phone shows a picture: downloaded once, then taken from the phone.
  assert.equal(await second.shows(second.cache().photos[0]), 'one');
  assert.equal(await second.shows(second.cache().photos[0]), 'one');
  assert.deepEqual(second.link.files.filter((line) => line.startsWith('download')), ['download p1.jpg']);
  // The phone that added a photo shows it without asking the server.
  assert.equal(await first.shows(first.cache().photos[1]), 'side');
  assert.deepEqual(first.link.files.filter((line) => line.startsWith('download')), []);

  await second.addPhoto('p3', '2026-12-01', 'front', 'two');
  assert.deepEqual(await filesOf(cloud), ['anna: side', 'anna: two'], 'the file of the replaced picture is removed');
  assert.deepEqual(photoRows(cloud), ['2026-12-01 front file', '2026-12-01 side file']);
  first.sync.save('photos', first.cache().photos.filter((photo) => photo.angle !== 'side'));
  await first.sync.refresh();
  assert.deepEqual(photoRows(cloud), ['2026-12-01 front file'], 'the side photo is deleted, the new front photo of the other phone stays');
  assert.deepEqual(await filesOf(cloud), ['anna: two'], 'and its file is removed');
  assert.deepEqual(first.cache().photos.map((photo) => photo.id), ['p3'], 'the first phone knows the new front picture');
  await second.comeBack();
  assert.deepEqual(second.cache().photos.map((photo) => photo.angle), ['front']);
  // The phones forget the pictures no photo needs any more.
  assert.deepEqual(await first.files.keys(), [], 'the phone that deleted keeps neither the deleted nor the replaced picture');
  assert.deepEqual(await second.files.keys(), ['p3']);
  assert.equal(await first.shows(first.cache().photos[0]), 'two');
}

// 7a. #204: a photo added without a network waits on the phone as a file and is sent when the
//     network is back, also after the app was closed. A row that could not be written after its
//     file was put is written later; nothing is sent twice and nothing is left without a row.
{
  const cloud = server();
  const first = await phone(cloud).open();
  first.link.offline = true;
  await quiet(() => first.addPhoto('offline', '2026-12-02', 'back', 'typed offline'));
  assert.deepEqual(first.cache().photos.map((photo) => photo.id), ['offline'], 'the phone shows the photo');
  assert.equal(await first.shows(first.cache().photos[0]), 'typed offline');
  assert.deepEqual([await filesOf(cloud), photoRows(cloud)], [[], []], 'the server has nothing yet');
  first.close();
  first.link.offline = false;
  await first.open();
  assert.deepEqual([await filesOf(cloud), photoRows(cloud)], [['anna: typed offline'], ['2026-12-02 back file']], 'sent when the app is opened with a network');

  cloud.refuse = (table, q) => table === 'user_statistics_photos' && q.op === 'upsert';
  await quiet(() => first.addPhoto('half', '2026-12-03', 'front', 'half sent'));
  assert.deepEqual([await filesOf(cloud), photoRows(cloud)], [['anna: half sent', 'anna: typed offline'], ['2026-12-02 back file']], 'the file is there, its row is not');
  assert.deepEqual(first.cache().photos.map((photo) => photo.id), ['half', 'offline'], 'the phone keeps the photo meanwhile');
  cloud.refuse = null;
  await first.comeBack();
  assert.deepEqual(photoRows(cloud), ['2026-12-02 back file', '2026-12-03 front file']);
  assert.deepEqual(await filesOf(cloud), ['anna: half sent', 'anna: typed offline'], 'one file a photo');
  const sentAgain = first.link.files.length;
  await first.comeBack();
  assert.deepEqual(first.link.files.slice(sentAgain), [], 'a sent photo is not sent again');

  // A file the storage did not take gets no row: a row never points to nothing.
  cloud.refuse = (table) => table === 'files';
  await quiet(() => first.addPhoto('no-file', '2026-12-05', 'back', 'not taken'));
  assert.deepEqual([await filesOf(cloud), photoRows(cloud)], [['anna: half sent', 'anna: typed offline'], ['2026-12-02 back file', '2026-12-03 front file']]);
  cloud.refuse = null;
  await first.comeBack();
  assert.deepEqual(photoRows(cloud), ['2026-12-02 back file', '2026-12-03 front file', '2026-12-05 back file']);
  first.sync.save('photos', first.cache().photos.filter((photo) => photo.id !== 'no-file'));
  await first.sync.refresh();

  // The browser cleared the pictures of the phone while a photo waited: there is nothing to send,
  // and the phone shows what the server keeps.
  first.link.offline = true;
  await quiet(() => first.addPhoto('lost', '2026-12-04', 'side', 'never sent'));
  await first.files.clear();
  first.link.offline = false;
  await first.comeBack('online');
  assert.deepEqual(first.cache().photos.map((photo) => photo.id), ['half', 'offline']);
  assert.deepEqual(photoRows(cloud), ['2026-12-02 back file', '2026-12-03 front file']);
}

// 7b. #204: the photos saved before lie in their rows as text. The screen opens at once and shows
//     them; then they are moved to the bucket one by one, and the row lets the text go.
{
  const cloud = server();
  for (const [index, angle] of ['front', 'back', 'side'].entries()) {
    cloud.tables.user_statistics_photos.push({ id: `row-old-${index}`, user_id: 'anna', taken_on: '2026-11-01', angle, image_path: null, image_data: asDataUrl(`old ${angle}`) });
  }
  // A row of another person is nobody else's business.
  cloud.tables.user_statistics_photos.push({ id: 'row-boris', user_id: 'boris', taken_on: '2026-11-01', angle: 'front', image_path: null, image_data: asDataUrl('boris') });
  const link = cloud.connect('anna');
  const device = phone(cloud);
  const opened = startStatisticsSync({ client: link.client, storage: device.storage, files: device.files, page: device.page, doc: device.doc, now: () => device.clock });
  const sync = await opened;
  // The round the screen waits for moved nothing: it only read the list, without the pictures.
  assert.deepEqual(link.files.filter((line) => line.startsWith('upload')), [], 'the screen does not wait for the move');
  assert.deepEqual(readStatisticsCache(device.storage).photos.map((photo) => [photo.angle, photo.rowId, photo.path]), [['back', 'row-old-1', undefined], ['front', 'row-old-0', undefined], ['side', 'row-old-2', undefined]]);
  assert.doesNotMatch([...device.storage.kept.values()].join(''), /data:/, 'the pictures of the rows are not read into localStorage');
  // A photo that is not moved yet is shown from its row, one row a request.
  const asked = link.requests;
  forgetPhotoUrls({ release: () => {} });
  const seen = [];
  await loadPhotoUrl(readStatisticsCache(device.storage).photos[0], { client: link.client, files: memoryPhotoFiles(), makeUrl: (blob) => { seen.push(blob); return 'blob:old'; } });
  assert.equal(await seen[0].text(), 'old back');
  await sync.refresh();
  assert.ok(link.requests > asked);
  assert.deepEqual(await filesOf(cloud), ['anna: old back', 'anna: old front', 'anna: old side'], 'every earlier photo is a file now');
  assert.deepEqual(photoRows(cloud), ['2026-11-01 back file', '2026-11-01 front file', '2026-11-01 front text', '2026-11-01 side file'], 'the rows of the person let the text go; the row of another person is untouched');
  const moved = readStatisticsCache(device.storage).photos;
  assert.deepEqual(moved.map((photo) => [photo.angle, Boolean(photo.path), photo.rowId]), [['back', true, undefined], ['front', true, undefined], ['side', true, undefined]]);
  assert.deepEqual(moved.map((photo) => photo.id), cloud.tables.user_statistics_photos.filter((row) => row.user_id === 'anna').map((row) => photoFileId(row.image_path)).sort((a, b) => moved.findIndex((photo) => photo.id === a) - moved.findIndex((photo) => photo.id === b)));
  // The phone that moved a photo has its picture: nothing is downloaded to show it.
  const downloads = link.files.filter((line) => line.startsWith('download')).length;
  forgetPhotoUrls({ release: () => {} });
  await loadPhotoUrl(moved[0], { client: link.client, files: device.files, makeUrl: () => 'blob:moved' });
  assert.equal(link.files.filter((line) => line.startsWith('download')).length, downloads);
  // Nothing is left to move: the next rounds put no file.
  const uploads = link.files.filter((line) => line.startsWith('upload')).length;
  await sync.refresh();
  assert.equal(link.files.filter((line) => line.startsWith('upload')).length, uploads);
  assert.equal(uploads, 3);

  // A version of the app from before #204 on another phone replaces a moved photo: it writes the
  // text of a new picture into the row. The row is moved again, the file of the old picture goes.
  const row = cloud.tables.user_statistics_photos.find((item) => item.user_id === 'anna' && item.angle === 'front');
  const stale = row.image_path;
  row.image_data = asDataUrl('new front of the old app');
  device.clock += 60_000;
  await sync.refresh();
  // Until it is moved the photo is the picture of the row, not the file the row still names.
  assert.deepEqual(readStatisticsCache(device.storage).photos.filter((photo) => photo.angle === 'front').map((photo) => [photo.rowId, photo.path]), [[row.id, undefined]]);
  await sync.refresh();
  assert.equal(row.image_data, null);
  assert.notEqual(row.image_path, stale);
  assert.deepEqual(await filesOf(cloud), ['anna: new front of the old app', 'anna: old back', 'anna: old side']);
  // Without a network nothing is moved, the row keeps its picture, and the move goes on later.
  row.image_data = asDataUrl('written without a network');
  await sync.refresh();
  link.offline = true;
  await quiet(() => sync.refresh());
  assert.ok(row.image_data, 'the row keeps the picture while there is no network');
  link.offline = false;
  await sync.refresh();
  await sync.refresh();
  assert.equal(row.image_data, null);
  assert.deepEqual(await filesOf(cloud), ['anna: old back', 'anna: old side', 'anna: written without a network']);

  // A picture of a kind the storage does not take stays in its row and does not hold the photos
  // after it; the developer is told once.
  cloud.tables.user_statistics_photos.push({ id: 'row-a-gif', user_id: 'anna', taken_on: '2026-09-01', angle: 'front', image_path: null, image_data: `data:image/gif;base64,${Buffer.from('a gif').toString('base64')}` });
  cloud.tables.user_statistics_photos.push({ id: 'row-z-late', user_id: 'anna', taken_on: '2026-09-02', angle: 'front', image_path: null, image_data: asDataUrl('after the gif') });
  const told = [];
  const realError = console.error;
  console.error = (...words) => told.push(words.join(' '));
  await sync.refresh();
  await sync.refresh();
  await sync.refresh();
  console.error = realError;
  assert.equal(told.filter((line) => line.startsWith('Unable to move a progress photo')).length, 1, told.join('\n'));
  assert.equal(told.length, 1, 'and the exchange itself did not fail');
  assert.ok(cloud.tables.user_statistics_photos.find((item) => item.id === 'row-a-gif').image_data, 'the refused photo is still in its row');
  assert.equal(cloud.tables.user_statistics_photos.find((item) => item.id === 'row-z-late').image_data, null, 'the photo after it is moved');
  assert.ok((await filesOf(cloud)).includes('anna: after the gif'));

  // A row whose text is not a picture is left as it is and is not asked for again and again.
  cloud.tables.user_statistics_photos.push({ id: 'row-broken', user_id: 'anna', taken_on: '2026-10-01', angle: 'front', image_path: null, image_data: 'not a picture' });
  await sync.refresh();
  await sync.refresh();
  const settled = link.requests;
  await sync.refresh();
  assert.equal(link.requests - settled, 4, 'a round reads the lists and asks nothing about the unreadable row');
  assert.equal(cloud.tables.user_statistics_photos.find((item) => item.id === 'row-broken').image_data, 'not a picture');
  sync.stop();
}

// 7b'. #204: two phones, or one screen opened twice in a row, move the same earlier photos at the
//      same time: a photo gets one file, and the screen that is open learns what was moved.
{
  const cloud = server();
  for (const [index, angle] of ['front', 'back', 'side'].entries()) {
    cloud.tables.user_statistics_photos.push({ id: `row-${index}`, user_id: 'anna', taken_on: '2026-11-02', angle, image_path: null, image_data: asDataUrl(`twice ${angle}`) });
  }
  const [first, second] = await Promise.all([phone(cloud).open(), phone(cloud).open()]);
  await Promise.all([first.sync.refresh(), second.sync.refresh()]);
  await Promise.all([first.sync.refresh(), second.sync.refresh()]);
  assert.deepEqual(await filesOf(cloud), ['anna: twice back', 'anna: twice front', 'anna: twice side'], 'one file a photo, whoever moved it');
  assert.deepEqual(cloud.tables.user_statistics_photos.map((row) => cloud.files.has(row.image_path)), [true, true, true], 'every row names a file that is there');
  for (const device of [first, second]) assert.deepEqual(device.cache().photos.map((photo) => Boolean(photo.path)), [true, true, true]);

  // The screen is closed while it moves and opened again at once (a tap on another tab and back).
  const again = server();
  for (let index = 0; index < 6; index += 1) {
    again.tables.user_statistics_photos.push({ id: `row-${index}`, user_id: 'anna', taken_on: `2026-11-1${index}`, angle: 'front', image_path: null, image_data: asDataUrl(`reopened ${index}`) });
  }
  const storage = memory();
  const pictures = memoryPhotoFiles();
  const closing = await phone(again, 'anna', storage, pictures).open();
  closing.close();
  const told = closing.changes.length;
  await idle();
  assert.ok(again.tables.user_statistics_photos.filter((row) => row.image_path).length <= 1, 'a closed screen moves no more photos than the one it was moving');
  const reopened = await phone(again, 'anna', storage, pictures).open();
  await reopened.sync.refresh();
  assert.equal((await filesOf(again)).length, 6, 'one file a photo');
  assert.deepEqual(again.tables.user_statistics_photos.map((row) => [row.image_data, again.files.has(row.image_path)]), Array(6).fill([null, true]));
  assert.equal(closing.changes.length, told, 'the closed screen tells nobody anything');
  assert.deepEqual(reopened.changes.at(-1).photos.map((photo) => Boolean(photo.path)), Array(6).fill(true), 'the open screen is told that the photos are files now');
  assert.deepEqual(reopened.cache().photos, reopened.changes.at(-1).photos);
}

// 7c. #204: the app from before kept the pictures in localStorage. Opened after the update, the
//     phone moves them to its store of files; a photo that waited to be sent is sent as a file.
{
  const cloud = server();
  cloud.tables.user_statistics_photos.push({ id: 'row-1', user_id: 'anna', taken_on: '2026-11-05', angle: 'front', image_path: null, image_data: asDataUrl('sent before') });
  const old = memory({
    'gym-statistics-cache-owner-v1': 'anna',
    'gym-statistics-photos-v1': JSON.stringify([{ id: 'row-1', date: '2026-11-05', angle: 'front', dataUrl: asDataUrl('sent before') }, { id: 'local-1', date: '2026-11-06', angle: 'back', dataUrl: asDataUrl('waited') }]),
    'gym-statistics-unsent-v1': JSON.stringify({ merged: true, seq: 1, measurements: {}, photos: { '2026-11-06|back': { op: 'put', n: 1 } }, favorites: {} }),
  });
  const device = await phone(cloud, 'anna', old).open();
  await device.sync.refresh();
  assert.doesNotMatch([...old.kept.values()].join(''), /data:|dataUrl/, 'no picture is left in localStorage');
  assert.deepEqual(await filesOf(cloud), ['anna: sent before', 'anna: waited'], 'the photo that waited is sent, the one sent before is moved');
  assert.deepEqual(photoRows(cloud), ['2026-11-05 front file', '2026-11-06 back file']);
  assert.deepEqual(device.cache().photos.map((photo) => [photo.date, photo.angle, Boolean(photo.path)]), [['2026-11-06', 'back', true], ['2026-11-05', 'front', true]]);

  // Without a network the pictures leave localStorage all the same, and the photo is still shown.
  const sent = memory({
    'gym-statistics-cache-owner-v1': 'anna',
    'gym-statistics-photos-v1': JSON.stringify([{ id: 'row-9', date: '2026-11-09', angle: 'front', dataUrl: asDataUrl('seen offline') }]),
    'gym-statistics-unsent-v1': JSON.stringify({ merged: true, seq: 0, measurements: {}, photos: {}, favorites: {} }),
  });
  const away = phone(server(), 'anna', sent);
  away.link.offline = true;
  await quiet(() => away.open());
  assert.doesNotMatch([...sent.kept.values()].join(''), /data:|dataUrl/, 'the pictures leave localStorage without a network too');
  assert.equal(await away.shows(away.cache().photos[0]), 'seen offline');

  // A phone that cannot keep files (no IndexedDB) and has no network: the picture of a photo that
  // waits stays where it was, so closing the app does not lose it.
  const offline = server();
  const waiting = memory({
    'gym-statistics-cache-owner-v1': 'anna',
    'gym-statistics-photos-v1': JSON.stringify([{ id: 'local-2', date: '2026-11-07', angle: 'side', dataUrl: asDataUrl('still waits') }]),
    'gym-statistics-unsent-v1': JSON.stringify({ merged: true, seq: 1, measurements: {}, photos: { '2026-11-07|side': { op: 'put', n: 1 } }, favorites: {} }),
  });
  const closed = phone(offline, 'anna', waiting);
  closed.link.offline = true;
  await quiet(() => closed.open());
  assert.match(waiting.kept.get('gym-statistics-photos-v1'), /dataUrl/, 'the picture stays until it is sent');
  closed.close();
  // The app is closed and opened: the pictures of the page are gone, the photo is sent from the list.
  const reopened = phone(offline, 'anna', waiting);
  await reopened.open();
  assert.deepEqual(await filesOf(offline), ['anna: still waits']);
}

// 7d. #204: a file no row points to is removed when it is old; a young one may be a photo another
//     phone is saving right now. The bucket is looked through once a day for a phone.
{
  const cloud = server();
  const day = 24 * 60 * 60 * 1000;
  const first = await phone(cloud).open();
  await first.addPhoto('kept', '2026-12-01', 'front', 'kept');
  first.close();
  cloud.files.set('anna/old-stray.jpg', { blob: jpeg('stray'), at: cloud.clock });
  cloud.files.set('boris/his.jpg', { blob: jpeg('his'), at: cloud.clock });
  cloud.clock += 2 * day;
  cloud.files.set('anna/young-stray.jpg', { blob: jpeg('being saved'), at: cloud.clock });
  first.clock = cloud.clock + 1000;
  await first.open();
  await idle();
  assert.deepEqual(await filesOf(cloud), ['anna: being saved', 'anna: kept', 'boris: his'], 'the old stray file is removed; the photo, the young file and the file of another person stay');
  first.close();
  const looked = first.link.files.filter((line) => line.startsWith('list')).length;
  await first.open();
  await idle();
  assert.equal(first.link.files.filter((line) => line.startsWith('list')).length, looked, 'not looked through again the same day');
  first.close();
  first.clock += day + 1000;
  cloud.clock += day + 1000;
  await first.open();
  await idle();
  assert.deepEqual(await filesOf(cloud), ['anna: kept', 'boris: his'], 'a day later the stray file is old');
}

// 7d'. There is no limit of photos (the owner's decision, December 2026), and the server gives a
//      long list in pages. Every page is read: no photo looks deleted and no file looks stray.
{
  const cloud = server();
  const day = 24 * 60 * 60 * 1000;
  const first = await phone(cloud).open();
  for (let index = 0; index < 7; index += 1) await first.addPhoto(`p${index}`, `2026-11-0${index + 1}`, 'front', `photo ${index}`);
  first.close();
  // The server gives three rows a request, whatever is asked for.
  cloud.pageRows = 3;
  cloud.clock += 2 * day;
  const second = phone(cloud);
  second.clock = cloud.clock + 1000;
  await second.open();
  await idle();
  assert.equal(second.cache().photos.length, 7, 'every photo is on the other phone');
  assert.ok(second.link.files.some((line) => line.startsWith('list')), 'the bucket was looked through');
  assert.equal((await filesOf(cloud)).length, 7, 'no file of a photo is swept as a stray one');
  // A new picture for a day of the last page removes the file it takes the place of.
  await second.addPhoto('again', '2026-11-01', 'front', 'photo again');
  const files = await filesOf(cloud);
  assert.equal(files.length, 7);
  assert.ok(files.includes('anna: photo again') && !files.includes('anna: photo 0'), files.join(', '));
  assert.equal(cloud.tables.user_statistics_photos.length, 7);
  second.close();
}

// 7e. #204: another person on the same phone gets neither the photos nor the pictures of the first.
{
  const cloud = server();
  const shared = memory();
  const pictures = memoryPhotoFiles();
  const anna = await phone(cloud, 'anna', shared, pictures).open();
  await anna.addPhoto('annas', '2026-12-01', 'front', 'anna');
  anna.close();
  const boris = await phone(cloud, 'boris', shared, pictures).open();
  assert.deepEqual(boris.cache().photos, []);
  assert.deepEqual(await pictures.keys(), [], 'the pictures of the first person are not kept for the second');
  const refused = await boris.link.client.storage.from('progress-photos').download('anna/annas.jpg');
  assert.equal(refused.error.statusCode, '404');
  // Also when the second person opens the app without a network.
  boris.close();
  const again = await phone(cloud, 'anna', shared, pictures).open();
  await again.shows(again.cache().photos[0]);
  assert.deepEqual(await pictures.keys(), ['annas']);
  again.close();
  const offline = phone(cloud, 'boris', shared, pictures);
  offline.link.offline = true;
  await quiet(() => offline.open());
  assert.deepEqual(await pictures.keys(), [], 'the pictures go at once, before the server is asked');
}

// 8. A phone that only ran the app from before #205 sends once what only it keeps — and from
//    then on takes a deletion made elsewhere as a deletion.
{
  const cloud = server();
  const other = await phone(cloud).open();
  other.sync.save('measurements', [measurement('on-server', '2026-11-01', 63)]);
  await other.sync.refresh();
  const old = memory({ 'gym-statistics-measurements-v1': JSON.stringify([measurement('only-here', '2026-11-20', 62)]), 'gym-statistics-favorites-v1': JSON.stringify(['workouts.sets']) });
  const earlier = await phone(cloud, 'anna', old).open();
  assert.deepEqual(serverIds(cloud), ['on-server', 'only-here'], 'the earlier phone sends its own measurement once');
  assert.deepEqual(earlier.ids(), ['on-server', 'only-here']);
  assert.deepEqual(cloud.tables.user_statistics_preferences[0].favorites, ['workouts.sets']);
  earlier.close();
  await other.comeBack();
  other.sync.save('measurements', other.cache().measurements.filter((item) => item.id !== 'only-here'));
  await other.sync.refresh();
  await earlier.open();
  assert.deepEqual(serverIds(cloud), ['on-server'], 'opened again, it does not send the deleted measurement back');
}

// 9. Another person signs in on the same phone: neither the lists nor the unsent changes of the
//    first one reach the second account.
{
  const cloud = server();
  const shared = memory();
  const anna = phone(cloud, 'anna', shared);
  await anna.open();
  anna.link.offline = true;
  const realError = console.error;
  console.error = () => {};
  anna.sync.save('measurements', [measurement('annas', '2026-12-01', 61)]);
  await anna.sync.refresh();
  console.error = realError;
  anna.close();
  const boris = await phone(cloud, 'boris', shared).open();
  assert.deepEqual(boris.ids(), [], 'the lists of the first person are not shown');
  assert.deepEqual(cloud.tables.user_statistics_measurements, [], 'and not saved under the second account');
}

// 10. The same app in another tab changed the lists: this tab is told and sends nothing itself.
{
  const cloud = server();
  const tab = await phone(cloud).open();
  const asked = tab.link.requests;
  saveStatisticsChange('favorites', ['workouts.duration'], tab.storage);
  tab.page.dispatchEvent(Object.assign(new Event('storage'), { key: 'gym-statistics-favorites-v1' }));
  assert.deepEqual(tab.changes.at(-1).favorites, ['workouts.duration']);
  tab.page.dispatchEvent(Object.assign(new Event('storage'), { key: 'gym-theme' }));
  assert.equal(tab.changes.length, 1, 'a change of something else is not a change of the statistics');
  await idle();
  assert.equal(tab.link.requests, asked);
}

// 11. Signed out there is nobody to exchange for: the lists stay on the phone.
{
  const storage = memory();
  const signedOut = { auth: { getSession: async () => ({ data: { session: null }, error: null }) } };
  assert.equal(await startStatisticsSync({ client: signedOut, storage, page: new EventTarget(), doc: new EventTarget() }), null);
  assert.equal(await startStatisticsSync({ client: null, storage, page: new EventTarget(), doc: new EventTarget() }), null);
  saveStatisticsChange('favorites', ['workouts.count'], storage);
  assert.deepEqual(readStatisticsCache(storage).favorites, ['workouts.count']);
}

console.log('statistics cloud sync: ok');
