// The tester's own copy of the server database (issue #213). The journeys of a real user need a
// server that really answers: a saved program must come back in the list, its workouts must
// land in the calendar. This file builds that server in a disposable PostgreSQL inside the
// tester (PGlite): the snapshot of the live schema, then every migration of the repository in
// order, the same way the database tests do it. Nothing here touches the real server.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { machineProfiles } from '../../data/exercise-catalog/machine-profiles.mjs';
import { IMPLEMENT_FAMILIES } from '../../src/lib/exerciseImplements.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
// The scheduler and the outgoing requests are Supabase extensions; here they are the stand-ins above.
const withoutPlatformExtensions = (sql) => sql.replace(/create\s+extension\s+if\s+not\s+exists\s+"?(pg_cron|pg_net|supabase_vault)"?[^;]*;/gi, '');

// The parts of the schema the snapshot of 2026-10-15 does not hold (it was taken for the
// catalogue of exercises and the programs): the account, the settings, nutrition, statistics,
// billing, sharing. In this order; a file that re-creates what the snapshot has is not here.
const SCHEMA_FILES = [
  'profiles.sql', 'account-profile.sql', 'account-avatar-storage.sql', 'user-app-settings.sql',
  'nutrition_targets.sql', 'recipes.sql', 'meal-plans.sql', 'nutrition-favorites.sql', 'supplement-catalog.sql',
  'support-requests.sql', 'statistics-cross-device-sync.sql', 'subscription-billing-notifications.sql',
  'exercise-library-user-data.sql', 'exercise-photo-storage.sql', 'program-sharing.sql',
];
const LIVE_ONLY = `
  alter table public.exercises add column if not exists catalog_number integer;
  alter table public.exercises add column if not exists variation_axes jsonb not null default '[]'::jsonb check (jsonb_typeof(variation_axes) = 'array');
  create unique index if not exists exercises_catalog_number_unique_idx on public.exercises (catalog_number) where catalog_number is not null;
`;
// These tables were made without grants of their own: a Supabase project gives them to every new table.
const PLATFORM_GRANTS = `
  grant select, insert, update, delete on public.user_statistics_measurements, public.user_statistics_photos, public.user_statistics_preferences to authenticated;
`;
const quote = (value) => '"' + String(value).replaceAll('"', '""') + '"';

// What Supabase gives every project and the migrations lean on: roles, the auth schema, the
// storage tables, and stand-ins for the scheduler, the outgoing requests and the vault.
const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema private; create schema extensions; create schema storage;
  create schema vault; create schema net; create schema cron;
  create table auth.users(id uuid primary key, email text unique, encrypted_password text,
    raw_user_meta_data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
    email_confirmed_at timestamptz default now(), email_change text);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  create function auth.role() returns text language sql stable as $$select current_user::text$$;
  create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('sub', current_setting('request.jwt.claim.sub', true))$$;
  create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text,
    metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), unique(bucket_id, name));
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]$$;
  create function storage.filename(name text) returns text language sql immutable as $$select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]$$;
  create table vault.decrypted_secrets(name text primary key, decrypted_secret text);
  create table net.sent(url text, body jsonb, headers jsonb, timeout_milliseconds int, at timestamptz default now());
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000)
    returns bigint language sql as $$insert into net.sent(url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds); select 1::bigint$$;
  create table cron.job(jobname text primary key, schedule text, command text, active boolean default true);
  create function cron.schedule(p_name text, p_timing text, p_command text) returns bigint language sql as
    $$insert into cron.job values (p_name, p_timing, p_command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint$$;
  create function cron.unschedule(p_name text) returns boolean language sql as $$delete from cron.job where jobname = p_name; select true$$;
  grant usage on schema public, auth, storage, extensions to authenticated, anon, service_role;
  grant all on all tables in schema storage to authenticated, anon, service_role;
`;

/**
 * Builds the database. Returns { db, problems }: `problems` lists every statement of the
 * build that the copy could not take, so that a gap of the copy is seen and not guessed.
 * `before`: the name of a migration; it and the later ones are left out, for a test that applies it itself.
 */
export async function buildDatabase({ log = () => {}, before = null } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  const problems = [];
  const attempt = async (label, sql) => {
    try { await db.exec(sql); return true; } catch (error) {
      problems.push(`${label}: ${error.message}`);
      // A file with its own «begin» leaves the transaction open when it fails.
      await db.exec('rollback').catch(() => {});
      return false;
    }
  };
  await db.exec(PLATFORM);
  await attempt('pgcrypto', 'create extension if not exists pgcrypto with schema extensions');

  const schema = JSON.parse(read('tests/fixtures/catalog-live-schema-20261015.json'));
  for (const table of schema.tables) await attempt(`table ${table.name}`, table.ddl);
  for (const constraint of [...schema.constraints].sort((a, b) => Number(a.foreign) - Number(b.foreign))) await attempt('constraint', constraint.sql);
  for (const sql of schema.indexes) await attempt('index', sql);
  for (const fn of schema.functions) await attempt(`function ${fn.name ?? ''}`, fn.sql);
  for (const sql of schema.triggers) await attempt('trigger', sql);
  for (const policy of schema.policies) {
    await attempt(`policy ${policy.name}`, `create policy ${quote(policy.name)} on public.${quote(policy.table)} as ${policy.permissive} for ${policy.cmd} to ${policy.roles.map(quote).join(',')} ${policy.qual ? `using (${policy.qual})` : ''} ${policy.check ? `with check (${policy.check})` : ''}`);
  }
  for (const table of schema.tables) if (table.rls) await attempt('rls', `alter table public.${quote(table.name)} enable row level security`);
  for (const grant of schema.grants) await attempt('grant', `grant ${grant.privilege} on public.${quote(grant.table)} to ${quote(grant.role)}`);
  log(`schema snapshot: ${schema.tables.length} tables`);
  for (const name of SCHEMA_FILES) await attempt(`schema ${name}`, withoutPlatformExtensions(read(`supabase/schema/${name}`)));

  // The storage of program covers is described at the end of a file whose first part (the first
  // version of the tables) the snapshot already holds.
  const persistence = read('supabase/schema/program-persistence.sql');
  await attempt('schema program-persistence.sql (covers storage)', persistence.slice(persistence.indexOf('insert into storage.buckets')));

  for (const name of readdirSync(path.join(root, 'supabase/migrations')).filter((file) => file.endsWith('.sql') && (!before || file < before)).sort()) {
    await attempt(`migration ${name}`, withoutPlatformExtensions(read(`supabase/migrations/${name}`)));
  }
  // What the real database has and no file of the repository creates (found on 2026-12-18 by
  // comparing the copy with the real one, column by column): two columns of the exercises.
  await attempt('live-only columns', LIVE_ONLY);
  await attempt('grants of the platform', PLATFORM_GRANTS);
  // The base of exercises people choose from: the same statements that filled the real one.
  for (const part of ['legs', 'chest', 'back', 'arms', 'shoulders']) await attempt(`exercises ${part}`, read(`data/exercise-catalog/rebuild-${part}-upsert.sql`));
  // The statements above give every card a new id, and the real base has its own. The app goes from
  // one card of a movement to another by the id the real base gave it (#178, exerciseImplements.js), so
  // those cards get that id here. Nothing points at a card yet; the id of a card never changes
  // afterwards, which is what the guard that is put aside for this one statement keeps.
  await attempt('ids of the cards of one movement: the guard aside', 'alter table public.exercises disable trigger exercise_v2_identity_guard');
  await attempt('ids of the cards of one movement', IMPLEMENT_FAMILIES.flatMap((family) => family.members)
    .map((member) => `update public.exercises set id = '${member.id}' where canonical_key = '${member.key}' and owner_id is null;`).join('\n'));
  await attempt('ids of the cards of one movement: the guard back', 'alter table public.exercises enable trigger exercise_v2_identity_guard');
  // The kinds of machines, filled in the real database by a script, and their links to the exercises:
  // the migration that links them ran above, before there was anything to link. It is repeatable.
  await attempt('machine profiles', Object.entries(machineProfiles).map(([code, columns]) => `insert into public.machine_profiles(code, name_ru, machine_category, loading_mechanism)
    values (${[code, ...columns].map((value) => `'${value.replaceAll("'", "''")}'`).join(', ')}) on conflict do nothing;`).join('\n'));
  await attempt('machines of the exercises', read('supabase/migrations/20261216120000_rebuilt_exercise_machines.sql'));
  // Two more that ran above before there was a base, both repeatable: an exercise at a crossover has no
  // machine (#285), and a card that asked the number of arms or legs has its pair (#239).
  // And the names without the implement (#178): the pairs above are made with the names they had.
  for (const name of ['20261225090000_cable_station_without_machine.sql', '20261225110000_exercises_by_arm_and_leg.sql', '20261225140000_exercise_names_without_implement.sql']) {
    if (!before || name < before) await attempt(`again: ${name}`, read(`supabase/migrations/${name}`));
  }
  return { db, problems };
}

// What the database looks like from outside, as short marks: the same questions are asked of the
// real one (tests/fixtures/live-schema-fingerprint-*.json), and the two answers must be equal.
// Spaces, line breaks, letter case and comments do not count: the same rule written twice is one rule.
const PLAIN = (sql) => `left(md5(lower(regexp_replace(${sql}, '\\s+', '', 'g'))), 6)`;
export const FINGERPRINT_QUERIES = {
  tables: `select c.relname || '=' || left(md5(string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then '!' else '' end, ';' order by a.attname)), 6) as mark
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped group by c.relname order by 1`,
  functions: `select p.proname || '/' || p.pronargs || '=' || ${PLAIN("regexp_replace(p.prosrc, '--[^\\n]*', '', 'g')")} as mark from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`,
  triggers: `select c.relname || '/' || t.tgname as mark from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname in ('public', 'auth') order by 1`,
  policies: `select tablename || '/' || policyname || '=' || ${PLAIN("coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || cmd || '|' || roles::text")} as mark from pg_policies where schemaname = 'public' order by 1`,
  storage_policies: `select policyname || '=' || ${PLAIN("coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || cmd || '|' || roles::text")} as mark from pg_policies where schemaname = 'storage' and tablename = 'objects' order by 1`,
};
export async function fingerprint(db) {
  const marks = {};
  for (const [kind, sql] of Object.entries(FINGERPRINT_QUERIES)) marks[kind] = (await db.query(sql)).rows.map((row) => row.mark);
  return marks;
}
