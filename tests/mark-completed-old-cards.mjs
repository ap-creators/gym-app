// «Отметить выполненной» fills a workout on the server with the weights of the last time. For an
// exercise of the rebuilt base the last time is often recorded on a card of the base before it, and
// the server looked only at the card of the exercise itself: the weight stayed empty.
// The app's map of old cards (src/lib/exercisePredecessors.js) now also lives on the server as a
// function, written from the map by scripts/exercise-predecessors-sql.mjs.
// What the person sees is walked by the tester (the path Т4).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { EXERCISE_PREDECESSORS } from '../src/lib/exercisePredecessors.js';
import { predecessorsFunctionSql } from '../scripts/exercise-predecessors-sql.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const migrations = readdirSync('supabase/migrations').filter((name) => name.endsWith('.sql')).sort();
const newestWith = (text) => read(`supabase/migrations/${migrations.filter((name) => read(`supabase/migrations/${name}`).includes(text)).at(-1)}`);

// ---- The server says what the map says. After a change of the map: a new migration with the function.
const holder = newestWith('function public.exercise_predecessor_ids(');
assert.ok(holder.includes(predecessorsFunctionSql()),
  'src/lib/exercisePredecessors.js changed: add a migration with «node scripts/exercise-predecessors-sql.mjs»');
assert.match(holder, /revoke all on function public\.exercise_predecessor_ids\(uuid\) from public, anon;\ngrant execute on function public\.exercise_predecessor_ids\(uuid\) to authenticated;/);

// ---- The function answers for every card as the map does, in the same order, and with nothing for a card without old ones.
const db = new PGlite();
try {
  await db.exec(predecessorsFunctionSql());
  const ids = Object.keys(EXERCISE_PREDECESSORS);
  assert.ok(ids.length >= 150, 'the map is there');
  const { rows } = await db.query('select id, public.exercise_predecessor_ids(id::uuid)::text[] as old from unnest($1::text[]) id', [ids]);
  assert.equal(rows.length, ids.length);
  for (const row of rows) assert.deepEqual(row.old, EXERCISE_PREDECESSORS[row.id], row.id);
  const [{ none, nobody }] = (await db.query("select public.exercise_predecessor_ids('00000000-0000-4000-8000-000000000001')::text[] as none, public.exercise_predecessor_ids(null)::text[] as nobody")).rows;
  assert.deepEqual([none, nobody], [[], []], 'a card without old ones, and no card');
} finally { await db.close(); }

// ---- «Отметить выполненной» looks at the card and its old cards; the rest of it is as it was.
const mark = newestWith('function public.mark_scheduled_workout_completed(');
const body = mark.slice(mark.indexOf('function public.mark_scheduled_workout_completed('));
assert.match(body, /v_cards := array\[v_row\.exercise_id\] \|\| public\.exercise_predecessor_ids\(v_row\.exercise_id\);/);
assert.match(body, /\(v_row\.exercise_id is not null and old_ex\.exercise_id=any\(v_cards\)\)/);
// A card recorded by name only is still found by its name.
assert.match(body, /or \(v_row\.exercise_id is null and old_ex\.exercise_id is null and old_ex\.exercise_name_snapshot=v_row\.exercise_name_snapshot\)\)/);
// The latest workout wins; of two cards of one workout, the exercise's own.
assert.match(body, /order by old_ws\.ended_at desc, \(old_ex\.exercise_id is not distinct from v_row\.exercise_id\) desc limit 1;/);
// Only completed working sets of the person's own completed workouts, set for set, as before.
assert.match(body, /where old_ws\.user_id=\(select auth\.uid\(\)\) and old_ws\.status='completed' and old_ws\.id<>v_session\n\s+and old_set\.set_number=v_row\.set_number and old_set\.set_type='working' and old_set\.completed=true/);
assert.match(body, /v_session := public\.start_workout\(p_scheduled_workout_id\);/);
assert.match(body, /perform public\.complete_workout\(v_session\);/);

console.log(`«Отметить выполненной» reads the old cards of an exercise: ${Object.keys(EXERCISE_PREDECESSORS).length} cards of the map on the server.`);
