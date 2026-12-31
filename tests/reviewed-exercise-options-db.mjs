// #366. Apply the release to a disposable database, then replay both sheet imports.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const migration = read('supabase/migrations/20261231130000_reviewed_exercise_options.sql');
const seeds = ['legs', 'shoulders'].map(group => read(`data/exercise-catalog/rebuild-${group}-upsert.sql`));
const before = JSON.parse(migration.split('$cards366$')[1]);

// The two reviewed snapshots, independent of JSONB's object key order. Preserve option order.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
assert.equal(digest(before), '4fd72d860994072ba66deffd48308010128f51c69299715c933e3953225cb1a3');
const after = structuredClone(before);
after[0].variation_axes[0].options[1].requires = { 'Отягощение': ['штанга', 'трап-гриф'] };
for (const [card, keep] of [[after[1], 'тренажёр'], [after[2], 'Гантели']]) {
  const axis = card.variation_axes[0];
  axis.options = axis.options.filter(option => option.label === keep);
  assert.equal(axis.options.length, 1);
  const option = axis.options[0];
  option.technique_full = option.technique_full.replace('Power Runner .', 'Power Runner.');
  card.description = option.technique_full;
}
assert.equal(digest(after), '0965aa4b9ef101a3db8bfdae1a59e194346c0a1e29914ded13debaa9e50cc69e');

const db = new PGlite();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const seed = async () => { for (const sql of seeds) await db.exec(sql); };
const reviewed = () => rows(`select id, catalog_number, canonical_key, owner_id, name, description, variation_axes
  from exercises where owner_id is null and catalog_number in (52,107,283) order by catalog_number`);
const snapshot = () => rows('select ctid::text, * from exercises order by id');
try {
  await db.exec(`
    create table exercises (
      id uuid primary key default gen_random_uuid(), canonical_key text unique, owner_id uuid, name text,
      description text, variation_axes jsonb, muscle_group text, exercise_type text, movement_type text,
      equipment text, source_sheet text, source_row int, status text, muscle_tags jsonb, equipment_tag text,
      technique text, movement_filter_type text, target_muscle text, synergists text
    );
    create table saved(exercise_id uuid references exercises(id), configuration jsonb);
  `);
  // The smoke tester builds the schema before assigning catalog numbers and importing the sheets.
  await db.exec(migration);
  await db.exec('alter table exercises add column catalog_number int unique');
  await seed();
  for (const card of after) {
    const [imported] = await rows('select name, description, variation_axes from exercises where canonical_key=$1', [card.canonical_key]);
    const { name, description, variation_axes } = card;
    assert.deepEqual(imported, { name, description, variation_axes });
  }
  const fresh = await snapshot();
  assert.equal(fresh.length, 113 + 58);
  await seed();
  assert.deepEqual(await snapshot(), fresh, 'repeating the imports must not rewrite a fresh catalog');

  // Model the live UUIDs and the pre-review data only in the disposable copy.
  for (const card of before) {
    await db.query(`update exercises set id=$1, catalog_number=$2, description=$3, variation_axes=$4,
      technique=case when $2 = 107 then $3 else 'independently authored' end,
      status='published' where canonical_key=$5`,
    [card.id, card.catalog_number, card.description, JSON.stringify(card.variation_axes), card.canonical_key]);
  }
  await db.exec(`
    insert into exercises(owner_id, name, variation_axes)
      select gen_random_uuid(), name, variation_axes from exercises where catalog_number is not null;
    insert into saved select id, variation_axes from exercises where catalog_number is not null;
  `);
  const history = await rows('select * from saved order by exercise_id');
  const unrelated = () => rows('select ctid::text, * from exercises where catalog_number is null order by id');
  const untouched = await unrelated();
  assert.deepEqual(await reviewed(), before);
  // A conflict on the last card rolls back the first two updates as well.
  for (const [change, restore] of [
    ["description='edited after review'", 'description=$1'],
    ["variation_axes='[]'", 'variation_axes=$1'],
    ['owner_id=gen_random_uuid()', 'owner_id=null'],
    ['catalog_number=999', 'catalog_number=283'],
  ]) {
    await db.query(`update exercises set ${change} where id=$1`, [before[2].id]);
    await assert.rejects(db.exec(migration), /changed.*283|283 changed/);
    await db.exec('rollback');
    const value = restore.startsWith('description') ? before[2].description : JSON.stringify(before[2].variation_axes);
    await db.query(`update exercises set ${restore} where canonical_key='rebuild_shoulders_58'`, restore.includes('$1') ? [value] : []);
    assert.deepEqual(await reviewed(), before);
  }
  await db.exec(migration);
  assert.deepEqual(await reviewed(), after);
  const once = await snapshot();
  await db.exec(migration);
  await seed();
  assert.deepEqual(await snapshot(), once, 'migration and imports must preserve all fields on rerun');
  assert.deepEqual(await unrelated(), untouched);
  assert.deepEqual(await rows('select * from saved order by exercise_id'), history);
  for (const card of once.filter(row => row.catalog_number)) {
    assert.equal(card.status, 'published');
    assert.equal(card.technique, card.catalog_number === 107 ? after[1].description : 'independently authored');
  }
  console.log('Reviewed exercise options #366 passed on local PostgreSQL.');
} finally {
  await db.close();
}
