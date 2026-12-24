// Statistics on several devices without polling (#205) and without losing changes (#324).
// Two «phones» of one person talk to one in-memory server through the real sync module.
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  let nextId = 1;
  function connect(userId) {
    const link = { offline: false, requests: 0 };
    function from(table) {
      const q = { op: 'select', filters: [], rows: null, conflict: null, single: false };
      const api = {
        select: () => api,
        order: () => api,
        eq(column, value) { q.filters.push((row) => String(row[column]) === String(value)); return api; },
        in(column, values) { q.filters.push((row) => values.includes(row[column])); return api; },
        delete() { q.op = 'delete'; return api; },
        upsert(payload, { onConflict }) { q.op = 'upsert'; q.rows = [].concat(payload); q.conflict = onConflict.split(','); return api; },
        maybeSingle() { q.single = true; return api; },
        then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
      };
      function run() {
        link.requests += 1;
        if (link.offline) return { data: null, error: new Error('Failed to fetch') };
        const matches = (row) => q.filters.every((filter) => filter(row));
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
        return { data: q.single ? (rows[0] ?? null) : rows, error: null };
      }
      return api;
    }
    link.client = { auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) }, from };
    return link;
  }
  return { tables, connect };
}

function memory(initial = {}) {
  const kept = new Map(Object.entries(initial));
  return { getItem: (key) => (kept.has(key) ? kept.get(key) : null), setItem: (key, value) => { kept.set(key, String(value)); }, removeItem: (key) => { kept.delete(key); }, kept };
}

// A phone: its own memory, its own link to the server, its own page events and clock.
function phone(cloud, userId = 'anna', storage = memory()) {
  const link = cloud.connect(userId);
  const device = {
    link, storage, page: new EventTarget(), doc: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    clock: 1_000_000, changes: [], sync: null,
    cache: () => readStatisticsCache(storage),
    ids: () => readStatisticsCache(storage).measurements.map((item) => item.id),
    async open() {
      device.sync = await startStatisticsSync({ client: link.client, storage, page: device.page, doc: device.doc, now: () => device.clock, onChange: (next) => device.changes.push(next) });
      return device;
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
  assert.equal(second.link.requests - before, 3, 'one read of the three tables for a return that fires three events');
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

// 7. Photos are known by their day and angle: a new picture replaces the old one, a deleted one
//    goes away on the other phone, the rest is not sent again.
{
  const cloud = server();
  const first = await phone(cloud).open();
  const second = await phone(cloud).open();
  first.sync.save('photos', [{ id: 'p1', date: '2026-12-01', angle: 'front', dataUrl: 'data:one' }, { id: 'p2', date: '2026-12-01', angle: 'side', dataUrl: 'data:side' }]);
  await first.sync.refresh();
  await second.comeBack();
  assert.deepEqual(second.cache().photos.map((photo) => `${photo.angle} ${photo.dataUrl}`), ['front data:one', 'side data:side']);
  second.sync.save('photos', [{ id: 'p3', date: '2026-12-01', angle: 'front', dataUrl: 'data:two' }, ...second.cache().photos.filter((photo) => photo.angle === 'side')]);
  await second.sync.refresh();
  assert.deepEqual(cloud.tables.user_statistics_photos.map((row) => `${row.angle} ${row.image_data}`).sort(), ['front data:two', 'side data:side']);
  first.sync.save('photos', first.cache().photos.filter((photo) => photo.angle !== 'side'));
  await first.sync.refresh();
  assert.deepEqual(cloud.tables.user_statistics_photos.map((row) => `${row.angle} ${row.image_data}`), ['front data:two'], 'the side photo is deleted, the new front photo of the other phone stays');
  await second.comeBack();
  assert.deepEqual(second.cache().photos.map((photo) => photo.angle), ['front']);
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
