// The tester's own server (issue #213): answers the app the way Supabase does, from the copy of
// the database built by database.mjs. The app in the journeys stand talks to it through
// tests/ui/journeys-supabase.js, which sends every request here as plain data:
//   query    a table request as the app wrote it: columns, filters, order, a write;
//   rpc      a server function with its arguments;
//   auth     sign-up, sign-in, the current user, a new password, account deletion;
//   storage  a file put, read, signed or removed;
//   door     what the app hands to another service: a letter, a payment, a push. Nothing is sent:
//            it is noted for the journey to read, and answered the way the journey said.
// A letter with a link (forgotten password, new address) carries it in the payload of its door:
// GET /__backend/verify does what the link of Supabase does, once, and sends the person to the app.
// Every request runs under the signed-in user's role, so the row security policies and the
// server functions decide exactly as on the real server.
import { buildDatabase } from './database.mjs';

const q = (name) => '"' + String(name).replaceAll('"', '""') + '"';
const fail = (status, code, message, details = null, hint = null) => ({ data: null, error: { code, message, details, hint }, status });

// «id, name, user_programs!inner(status)» → a tree of columns and embedded tables.
export function parseSelect(text) {
  const parts = [];
  let depth = 0, start = 0;
  const source = String(text ?? '*');
  for (let index = 0; index <= source.length; index += 1) {
    const char = source[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if ((char === ',' && depth === 0) || index === source.length) { parts.push(source.slice(start, index).trim()); start = index + 1; }
  }
  return parts.filter(Boolean).map((part) => {
    const embed = /^(?:(\w+):)?(\w+)((?:!\w+)*)\((.*)\)$/s.exec(part);
    if (embed) {
      const marks = embed[3].split('!').filter(Boolean);
      return { kind: 'embed', alias: embed[1] ?? embed[2], table: embed[2], inner: marks.includes('inner'), hint: marks.find((mark) => mark !== 'inner' && mark !== 'left') ?? null, items: parseSelect(embed[4]) };
    }
    if (part === '*') return { kind: 'all' };
    const column = /^(?:(\w+):)?(\w+)(?:::(\w+))?$/.exec(part);
    if (!column) throw Object.assign(new Error(`unsupported select item "${part}"`), { code: 'PGRST100' });
    return { kind: 'column', alias: column[1] ?? column[2], name: column[2], cast: column[3] ?? null };
  });
}

export async function createBackend({ log = () => {} } = {}) {
  const { db, problems } = await buildDatabase({ log });
  const files = new Map();
  const seen = { tables: new Set(), functions: new Set() };
  const refusals = [];
  const doors = [];
  const doorAnswers = new Map();

  // ---- What the database says about itself: column types, keys, links between tables.
  const columnTypes = new Map();
  for (const row of (await db.query(`select c.relname t, a.attname c, format_type(a.atttypid, a.atttypmod) type
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped`)).rows) {
    if (!columnTypes.has(row.t)) columnTypes.set(row.t, new Map());
    columnTypes.get(row.t).set(row.c, row.type);
  }
  const links = (await db.query(`select con.conname name, c.relname t, a.attname c, rc.relname rt, ra.attname rcol
    from pg_constraint con join pg_class c on c.oid = con.conrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_class rc on rc.oid = con.confrelid join pg_namespace rn on rn.oid = rc.relnamespace
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
    join pg_attribute ra on ra.attrelid = con.confrelid and ra.attnum = con.confkey[1]
    where con.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public' and array_length(con.conkey, 1) = 1`)).rows;
  const primaryKeys = new Map((await db.query(`select c.relname t, string_agg(a.attname, ',' order by array_position(con.conkey, a.attnum)) cols
    from pg_constraint con join pg_class c on c.oid = con.conrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any(con.conkey)
    where con.contype = 'p' and n.nspname = 'public' group by c.relname`)).rows.map((row) => [row.t, row.cols]));

  const typeOf = (table, column) => {
    const type = columnTypes.get(table)?.get(column);
    if (!type) throw Object.assign(new Error(`column ${table}.${column} does not exist`), { code: '42703' });
    return type;
  };
  const relation = (table, other, hint) => {
    const found = links.filter((link) => ((link.t === table && link.rt === other) || (link.t === other && link.rt === table)) && (!hint || link.name === hint || link.c === hint));
    if (!found.length) throw Object.assign(new Error(`Could not find a relationship between '${table}' and '${other}' in the schema cache`), { code: 'PGRST200' });
    const link = found[0];
    return link.t === table
      ? { many: false, join: (parent, child) => `${child}.${q(link.rcol)} = ${parent}.${q(link.c)}` }
      : { many: true, join: (parent, child) => `${child}.${q(link.c)} = ${parent}.${q(link.rcol)}` };
  };

  // ---- A table request → one SQL statement.
  function condition(table, alias, filter, params) {
    const column = `${alias}.${q(filter.column)}`;
    const type = typeOf(table, filter.column);
    const param = (value) => { params.push(value); return `$${params.length}`; };
    const scalar = (value) => `${param(value === null || value === undefined ? null : typeof value === 'object' ? JSON.stringify(value) : String(value))}::${type}`;
    const signs = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };
    let sql;
    if (signs[filter.op]) sql = `${column} ${signs[filter.op]} ${scalar(filter.value)}`;
    else if (filter.op === 'is') sql = `${column} is ${filter.value === null ? 'null' : filter.value === true ? 'true' : 'false'}`;
    else if (filter.op === 'in') sql = `${column} = any(array(select jsonb_array_elements_text(${param(JSON.stringify(filter.value ?? []))}::jsonb))::${type}[])`;
    else if (filter.op === 'contains') {
      sql = type.endsWith('[]')
        ? `${column} @> array(select jsonb_array_elements_text(${param(JSON.stringify(filter.value))}::jsonb))::${type}`
        : `${column} @> ${param(JSON.stringify(filter.value))}::jsonb`;
    } else throw Object.assign(new Error(`unsupported filter "${filter.op}"`), { code: 'PGRST100' });
    return filter.negate ? `not (${sql})` : sql;
  }

  function selectList(table, alias, items, request, params, counter) {
    const where = [];
    const list = items.map((item) => {
      if (item.kind === 'all') return `${alias}.*`;
      if (item.kind === 'column') { typeOf(table, item.name); return `${alias}.${q(item.name)}${item.cast ? `::${item.cast}` : ''} as ${q(item.alias)}`; }
      const child = `e${counter.next += 1}`;
      seen.tables.add(item.table);
      const link = relation(table, item.table, item.hint);
      const nested = selectList(item.table, child, item.items, { filters: [], order: [] }, params, counter);
      const own = (request.filters ?? []).filter((filter) => filter.foreign === item.table || filter.foreign === item.alias)
        .map((filter) => condition(item.table, child, filter, params));
      const conditions = [link.join(alias, child), ...own, ...nested.where].join(' and ');
      const order = (request.order ?? []).filter((entry) => entry.foreign === item.table || entry.foreign === item.alias)
        .map((entry) => `${child}.${q(entry.column)} ${entry.ascending === false ? 'desc' : 'asc'}`).join(', ');
      const rows = `select ${nested.list} from public.${q(item.table)} ${child} where ${conditions}${order ? ` order by ${order}` : ''}`;
      if (item.inner) where.push(`exists (select 1 from public.${q(item.table)} ${child} where ${conditions})`);
      return link.many
        ? `(select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from (${rows}) s) as ${q(item.alias)}`
        : `(select to_jsonb(s) from (${rows} limit 1) s) as ${q(item.alias)}`;
    });
    return { list: list.join(', '), where };
  }

  function tableStatement(request) {
    const { table } = request;
    if (!columnTypes.has(table)) throw Object.assign(new Error(`Could not find the table 'public.${table}' in the schema cache`), { code: 'PGRST205', status: 404 });
    const params = [];
    const ownFor = (list) => (request.filters ?? []).filter((filter) => !filter.foreign).map((filter) => condition(table, 'a0', filter, list));
    const own = ownFor(params);
    const tail = () => {
      const order = (request.order ?? []).filter((entry) => !entry.foreign).map((entry) =>
        `a0.${q(entry.column)} ${entry.ascending === false ? 'desc' : 'asc'}${entry.nullsFirst === true ? ' nulls first' : entry.nullsFirst === false ? ' nulls last' : ''}`).join(', ');
      const limit = request.range ? request.range[1] - request.range[0] + 1 : request.limit;
      return `${order ? ` order by ${order}` : ''}${Number.isInteger(limit) ? ` limit ${limit}` : ''}${request.range ? ` offset ${request.range[0]}` : ''}`;
    };
    // The rows the request asks for; `counting` gives how many there are without the page limits.
    const wrap = (source, where, list = params, counting = false) => {
      const picked = selectList(table, 'a0', parseSelect(request.select), request, list, { next: 0 });
      const conditions = [...where, ...picked.where];
      const body = `select ${picked.list} from ${source} a0${conditions.length ? ` where ${conditions.join(' and ')}` : ''}`;
      return counting ? `select count(*)::int as count from (${body}) r` : `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as data from (${body}${tail()}) r`;
    };
    const whereSql = own.length ? ` where ${own.join(' and ')}` : '';

    if (request.action === 'select') {
      const sql = wrap(`public.${q(table)}`, own);
      const countParams = [];
      const count = request.count ? { sql: wrap(`public.${q(table)}`, ownFor(countParams), countParams, true), params: countParams } : null;
      return { sql, params, count };
    }
    // «update … from» would return the columns of both sides: only the row of the table is wanted.
    const returning = request.select === null || request.select === undefined ? '' : request.action === 'update' || request.action === 'delete' ? ' returning a0.*' : ' returning *';
    const finish = (write) => (returning ? { sql: `with w as (${write}${returning}) ${wrap('w', [])}`, params } : { sql: write, params, silent: true });
    if (request.action === 'delete') return finish(`delete from public.${q(table)} a0${whereSql}`);

    const rows = Array.isArray(request.values) ? request.values : [request.values ?? {}];
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    for (const key of keys) typeOf(table, key);
    params.push(JSON.stringify(Array.isArray(request.values) ? rows : rows[0]));
    const payload = `$${params.length}::jsonb`;
    const columns = keys.map(q).join(', ');
    if (request.action === 'update') {
      return finish(`update public.${q(table)} a0 set ${keys.map((key) => `${q(key)} = p.${q(key)}`).join(', ')} from jsonb_populate_record(null::public.${q(table)}, ${payload}) p${whereSql}`);
    }
    const insert = `insert into public.${q(table)} (${columns}) select ${columns} from jsonb_populate_recordset(null::public.${q(table)}, ${Array.isArray(request.values) ? payload : `jsonb_build_array(${payload})`})`;
    if (request.action === 'insert') return finish(insert);
    const target = (request.onConflict || primaryKeys.get(table) || 'id').split(',').map((name) => q(name.trim()));
    const updates = keys.filter((key) => !target.includes(q(key))).map((key) => `${q(key)} = excluded.${q(key)}`);
    return finish(`${insert} on conflict (${target.join(', ')}) ${request.ignoreDuplicates || !updates.length ? 'do nothing' : `do update set ${updates.join(', ')}`}`);
  }

  // ---- A server function with named arguments.
  async function functionStatement(name, args = {}) {
    const names = Object.keys(args ?? {});
    const candidates = (await db.query(`select p.oid, p.proretset as is_set, p.prorettype::regtype::text as returns, coalesce(p.proargnames, '{}') as names,
        coalesce((select array_agg(format_type(t, null) order by n) from unnest(p.proargtypes::oid[]) with ordinality as x(t, n)), '{}') as types,
        p.pronargs as total, p.pronargdefaults as optional
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name])).rows;
    const fn = candidates.find((candidate) => names.every((arg) => candidate.names.slice(0, candidate.total).includes(arg)) && names.length >= candidate.total - candidate.optional);
    if (!fn) throw Object.assign(new Error(`Could not find the function public.${name}(${names.join(', ')}) in the schema cache`), { code: 'PGRST202', status: 404 });
    const params = [];
    const list = names.map((arg) => {
      const type = fn.types[fn.names.indexOf(arg)];
      const value = args[arg];
      if (value !== null && value !== undefined && type.endsWith('[]') && Array.isArray(value)) {
        params.push(JSON.stringify(value));
        return `${q(arg)} => array(select jsonb_array_elements_text($${params.length}::jsonb))::${type}`;
      }
      params.push(value === null || value === undefined ? null : typeof value === 'object' ? JSON.stringify(value) : String(value));
      return `${q(arg)} => $${params.length}::${type}`;
    }).join(', ');
    const call = `public.${q(name)}(${list})`;
    if (fn.is_set) return { sql: `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as data from ${call} r`, params };
    if (fn.returns === 'void') return { sql: `select ${call}`, params, silent: true };
    return { sql: `select to_jsonb(${call}) as data`, params };
  }

  // ---- One request at a time, under the role of who asks.
  let queue = Promise.resolve();
  const as = (userId, work) => {
    const next = queue.then(async () => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? '']);
      await db.exec(`set role ${userId ? 'authenticated' : 'anon'}`);
      try { return await work(); } finally { await db.exec('reset role'); }
    });
    queue = next.catch(() => {});
    return next;
  };
  const admin = (sql, params = []) => as(null, async () => { await db.exec('reset role'); return (await db.query(sql, params)).rows; });
  const refused = (error) => {
    const code = error.code ?? 'XX000';
    const status = error.status ?? (code === '42501' ? 403 : code === '23505' ? 409 : code.startsWith('PGRST') ? 400 : 400);
    return fail(status, code, error.message, error.detail ?? null, error.hint ?? null);
  };

  async function table(userId, request) {
    seen.tables.add(request.table);
    try {
      const statement = tableStatement(request);
      return await as(userId, async () => {
        const result = await db.query(statement.sql, statement.params);
        let data = statement.silent ? null : result.rows[0]?.data ?? [];
        const count = statement.count ? (await db.query(statement.count.sql, statement.count.params)).rows[0].count : null;
        if (request.head) data = null;
        else if (request.single && data) {
          if (data.length === 1) [data] = data;
          else if (data.length === 0 && request.single === 'maybe') data = null;
          else return fail(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned', `The result contains ${data.length} rows`);
        }
        return { data, error: null, count, status: request.action === 'insert' ? 201 : 200 };
      });
    } catch (error) { return refused(error); }
  }

  async function rpc(userId, { name, args }) {
    seen.functions.add(name);
    try {
      const statement = await as(null, () => functionStatement(name, args));
      return await as(userId, async () => {
        const result = await db.query(statement.sql, statement.params);
        return { data: statement.silent ? null : result.rows[0]?.data ?? null, error: null, status: 200 };
      });
    } catch (error) { return refused(error); }
  }

  // ---- Accounts. An address is confirmed at once, unless the journey asks for the letter of the real
  // server: server.answer('mail:confirm-signup', { data: {}, error: null }).
  const CONFIRM = 'mail:confirm-signup';
  const mailLinks = new Map();
  /** A letter with a link that works once. */
  const letter = (name, type, row, redirectTo) => {
    const token = crypto.randomUUID();
    mailLinks.set(token, { type, userId: row.id });
    doors.push({ door: name, payload: { email: type === 'email_change' ? row.email_change : row.email, redirectTo: redirectTo ?? null, link: `/__backend/verify?${new URLSearchParams({ token, type, redirect_to: redirectTo ?? '/' })}` }, user: row.id });
  };
  /** The tap on the link of a letter: where the person is sent. */
  async function verify(token, redirectTo) {
    const link = mailLinks.get(token);
    mailLinks.delete(token);
    const [row] = link ? await admin('select * from auth.users where id = $1', [link.userId]) : [];
    if (!row) return `${redirectTo}#${new URLSearchParams({ error: 'access_denied', error_code: 'otp_expired', error_description: 'Email link is invalid or has expired' })}`;
    if (link.type === 'email_change') await admin('update auth.users set email = email_change, email_change = null where id = $1', [row.id]);
    else await admin('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [row.id]);
    return `${redirectTo}#${new URLSearchParams({ access_token: row.id, refresh_token: `refresh-${row.id}`, expires_in: '3600', token_type: 'bearer', type: link.type })}`;
  }
  const userRow = (row) => (row ? { id: row.id, aud: 'authenticated', role: 'authenticated', email: row.email, user_metadata: row.raw_user_meta_data ?? {}, created_at: row.created_at, ...(row.email_change ? { new_email: row.email_change } : {}) } : null);
  const sessionOf = (user) => ({ access_token: user.id, token_type: 'bearer', expires_in: 3600, refresh_token: `refresh-${user.id}`, user });
  const authError = (status, code, message) => ({ data: { user: null, session: null }, error: { name: 'AuthApiError', status, code, message } });
  async function auth(userId, request) {
    const email = String(request.email ?? '').trim().toLowerCase();
    try {
      if (request.action === 'signUp') {
        if (String(request.password ?? '').length < 6) return authError(422, 'weak_password', 'Password should be at least 6 characters.');
        const confirming = doorAnswers.has(CONFIRM);
        const [known] = await admin('select * from auth.users where email = $1', [email]);
        if (known && !confirming) return authError(422, 'user_already_exists', 'User already registered');
        // With letters on, Supabase does not tell that an address is taken: the answer looks like that
        // of a new account, only nothing is made and no letter goes out.
        if (known?.email_confirmed_at) return { data: { user: { ...userRow(known), id: crypto.randomUUID(), user_metadata: {}, identities: [] }, session: null }, error: null };
        const [row] = known ? [known] : await admin(`insert into auth.users(id, email, encrypted_password, raw_user_meta_data, email_confirmed_at)
          values (gen_random_uuid(), $1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3::jsonb, case when $4::boolean then null else now() end) returning *`, [email, request.password, JSON.stringify(request.data ?? {}), confirming]);
        const user = userRow(row);
        if (confirming) { letter(CONFIRM, 'signup', row, request.redirectTo); return { data: { user, session: null }, error: null }; }
        return { data: { user, session: sessionOf(user) }, error: null };
      }
      if (request.action === 'signIn') {
        const [row] = await admin('select * from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [email, String(request.password ?? '')]);
        if (!row) return authError(400, 'invalid_credentials', 'Invalid login credentials');
        if (!row.email_confirmed_at) return authError(400, 'email_not_confirmed', 'Email not confirmed');
        const user = userRow(row);
        return { data: { user, session: sessionOf(user) }, error: null };
      }
      if (request.action === 'getUser') {
        const [row] = userId ? await admin('select * from auth.users where id = $1', [userId]) : [];
        return row ? { data: { user: userRow(row) }, error: null } : { data: { user: null }, error: { name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' } };
      }
      if (request.action === 'recover') {
        // An address without an account gets the same answer and no letter.
        const [row] = await admin('select * from auth.users where email = $1', [email]);
        if (row) letter('mail:reset-password', 'recovery', row, request.redirectTo);
        return doorAnswers.get('mail:reset-password') ?? { data: {}, error: null };
      }
      if (request.action === 'updateUser') {
        if (!userId) return authError(401, 'no_authorization', 'Auth session missing!');
        // The old address stays until the link in the letter to the new one is opened.
        if (request.email !== undefined) {
          if ((await admin('select 1 from auth.users where email = $1 and id <> $2', [email, userId])).length) return authError(422, 'email_exists', 'A user with this email address has already been registered');
          const [row] = await admin('update auth.users set email_change = $2 where id = $1 and email <> $2 returning *', [userId, email]);
          if (row) letter('mail:email-change', 'email_change', row, request.redirectTo);
        }
        if (request.password !== undefined) {
          if (String(request.password).length < 6) return authError(422, 'weak_password', 'Password should be at least 6 characters.');
          if ((await admin('select 1 from auth.users where id = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [userId, request.password])).length) {
            return authError(422, 'same_password', 'New password should be different from the old password.');
          }
          await admin("update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1", [userId, request.password]);
        }
        if (request.data) await admin('update auth.users set raw_user_meta_data = raw_user_meta_data || $2::jsonb where id = $1', [userId, JSON.stringify(request.data)]);
        const [row] = await admin('select * from auth.users where id = $1', [userId]);
        return { data: { user: userRow(row) }, error: null };
      }
      if (request.action === 'deleteUser') {
        if (!userId) return { data: null, error: { message: 'Unauthorized' } };
        // The same buckets and the same order as in supabase/functions/delete-account: the
        // account first, the files after it, so that a refused deletion leaves the files alone.
        const buckets = ['account-avatars', 'exercise-photos', 'exercise-videos', 'program-covers', 'progress-photos'];
        await admin('delete from auth.users where id = $1', [userId]);
        for (const key of [...files.keys()]) if (buckets.includes(key.split('/')[0]) && key.split('/')[1] === userId) files.delete(key);
        await admin("delete from storage.objects where bucket_id = any($2::text[]) and split_part(name, '/', 1) = $1", [userId, buckets]);
        return { data: { deleted: true }, error: null };
      }
      return { data: {}, error: null };
    } catch (error) { return authError(500, 'unexpected_failure', error.message); }
  }

  // ---- Files: the rows of storage.objects obey the bucket policies, the bytes stay in memory.
  async function storage(userId, request) {
    const { bucket } = request;
    const storageError = (statusCode, message) => ({ data: null, error: { name: 'StorageApiError', statusCode: String(statusCode), message } });
    try {
      if (request.action === 'upload') {
        const [rules] = await admin('select * from storage.buckets where id = $1', [bucket]);
        if (!rules) return storageError(404, 'Bucket not found');
        const bytes = Buffer.from(request.base64 ?? '', 'base64');
        if (rules.file_size_limit && bytes.length > Number(rules.file_size_limit)) return storageError(413, 'The object exceeded the maximum allowed size');
        if (rules.allowed_mime_types?.length && !rules.allowed_mime_types.includes(request.contentType)) return storageError(415, `mime type ${request.contentType} is not supported`);
        await as(userId, () => db.query(`insert into storage.objects(bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $3, $4::jsonb)
          ${request.upsert ? 'on conflict (bucket_id, name) do update set updated_at = now(), metadata = excluded.metadata' : ''}`,
        [bucket, request.path, userId, JSON.stringify({ size: bytes.length, mimetype: request.contentType })]));
        files.set(`${bucket}/${request.path}`, { bytes, contentType: request.contentType });
        return { data: { path: request.path, fullPath: `${bucket}/${request.path}` }, error: null };
      }
      if (request.action === 'sign') {
        const rows = await as(userId, async () => (await db.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, request.path])).rows);
        if (!rows.length || !files.has(`${bucket}/${request.path}`)) return storageError(404, 'Object not found');
        return { data: { signedUrl: `/__backend/file/${bucket}/${request.path.split('/').map(encodeURIComponent).join('/')}` }, error: null };
      }
      // A copy reads the source and puts the new file, each under its own policy.
      if (request.action === 'copy') {
        const [source] = await as(userId, async () => (await db.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucket, request.path])).rows);
        const file = files.get(`${bucket}/${request.path}`);
        if (!source || !file) return storageError(404, 'Object not found');
        await as(userId, () => db.query('insert into storage.objects(bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $3, $4::jsonb)', [bucket, request.to, userId, JSON.stringify(source.metadata)]));
        files.set(`${bucket}/${request.to}`, file);
        return { data: { path: `${bucket}/${request.to}` }, error: null };
      }
      // The files of a folder, as storage-js lists them: only those the person may read.
      if (request.action === 'list') {
        const folder = String(request.prefix ?? '').replace(/\/+$/, '');
        const rows = await as(userId, async () => (await db.query(`select id, name, created_at, updated_at, metadata from storage.objects
          where bucket_id = $1 and name like $2 || '/%' order by name limit $3`, [bucket, folder, request.limit ?? 100])).rows);
        return { data: rows.map((row) => ({ ...row, name: row.name.slice(folder.length + 1) })), error: null };
      }
      if (request.action === 'remove') {
        const rows = await as(userId, async () => (await db.query('delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name', [bucket, request.paths ?? []])).rows);
        for (const row of rows) files.delete(`${bucket}/${row.name}`);
        return { data: rows, error: null };
      }
      return storageError(400, `unsupported storage action ${request.action}`);
    } catch (error) {
      return storageError(error.code === '42501' ? 403 : error.code === '23505' ? 409 : 400, error.code === '42501' ? 'new row violates row-level security policy' : error.code === '23505' ? 'The resource already exists' : error.message);
    }
  }

  // ---- Another service. Without an answer from the journey a letter «is sent» and a function is not connected.
  async function door(userId, request) {
    doors.push({ door: request.door, payload: request.payload ?? null, user: userId });
    if (doorAnswers.has(request.door)) return doorAnswers.get(request.door);
    return request.door.startsWith('function:') ? { data: null, error: { message: `Edge Function ${request.door.slice(9)} is not available on the journeys stand` }, quiet: true } : { data: {}, error: null };
  }

  return {
    db, problems, seen, verify,
    /** One request of the app. `userId` is who is signed in, or null. */
    async handle(userId, request) {
      const answer = await (request.kind === 'query' ? table(userId, request)
        : request.kind === 'rpc' ? rpc(userId, request)
        : request.kind === 'auth' ? auth(userId, request)
        : request.kind === 'storage' ? storage(userId, request)
        : request.kind === 'door' ? door(userId, request)
        : fail(400, 'PGRST100', `unknown request kind ${request.kind}`));
      // What the server refused: a journey fails on a refusal it did not expect.
      if (answer?.error && !answer.quiet) {
        const what = request.kind === 'query' ? `${request.action} ${request.table}` : request.kind === 'rpc' ? `rpc ${request.name}` : `${request.kind} ${request.action}${request.bucket ? ' ' + request.bucket : ''}`;
        refusals.push(`${what} → ${answer.error.code ?? answer.error.statusCode ?? answer.error.status ?? ''} ${answer.error.message}`.replace(/\s+/g, ' '));
      }
      return answer;
    },
    /** The tables and the server functions the requests reached since the last call. */
    takeSeen() {
      const taken = { tables: [...seen.tables], functions: [...seen.functions] };
      seen.tables.clear();
      seen.functions.clear();
      return taken;
    },
    /** The refusals since the last call. */
    takeRefusals: () => refusals.splice(0),
    /** What went to the doors of other services since the last call: [{ door, payload, user }]. */
    takeDoors: () => doors.splice(0),
    /** What a door answers from now on: { data, error }. Without arguments every door answers as at the start. */
    answerDoor: (name, answer) => { if (name === undefined) doorAnswers.clear(); else doorAnswers.set(name, answer); },
    file: (key) => files.get(key) ?? null,
    /** For the checks of a journey: what really is in the database, past every policy. */
    rows: (sql, params) => admin(sql, params),
    close: () => db.close(),
  };
}

/** The server as a part of the stand's Vite: POST /__backend with a request, GET /__backend/file/… */
export function backendPlugin(options = {}) {
  let backend;
  return {
    name: 'journeys-backend',
    async configureServer(server) {
      backend = options.backend ?? await createBackend({ log: options.log });
      server.journeysBackend = backend;
      server.middlewares.use('/__backend', async (request, response) => {
        try {
          if (request.method === 'GET' && request.url.startsWith('/verify?')) {
            const asked = new URL(request.url, 'http://stand').searchParams;
            response.statusCode = 303;
            response.setHeader('Location', await backend.verify(asked.get('token'), asked.get('redirect_to')));
            response.end();
            return;
          }
          if (request.method === 'GET') {
            const file = backend.file(decodeURIComponent(request.url.replace(/^\/file\//, '').split('?')[0]));
            if (!file) { response.statusCode = 404; response.end('Object not found'); return; }
            response.setHeader('Content-Type', file.contentType || 'application/octet-stream');
            response.end(file.bytes);
            return;
          }
          const chunks = [];
          for await (const chunk of request) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const result = await backend.handle(request.headers['x-user'] || null, body);
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(result));
        } catch (error) {
          response.statusCode = 500;
          response.end(JSON.stringify({ data: null, error: { message: error.message } }));
        }
      });
    },
  };
}
