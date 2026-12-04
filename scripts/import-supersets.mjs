// Issue #168: prepares the import of supersets from the trainers' Google Sheet into the catalog
// programs. It changes nothing by itself: it reads two CSV exports of the sheet and a JSON dump of
// `catalog_programs`, and writes a report (what loads, what is skipped and why) and an SQL file with
// the new `source_payload` of every changed program. The SQL is applied by hand after the owner's OK.
//
//   node scripts/import-supersets.mjs --supersets <«Импорт — суперсеты».csv> \
//     --positions <«Импорт — упражнения».csv> --catalog <catalog.json> --out <folder>
//
// catalog.json: `select id, name, source_key, source_payload from public.catalog_programs` as a JSON array.
//
// A superset is loaded only when every one of its members is «Готово» in the sheet and has an
// exercise of the base: rows «На проверку» wait for the trainer's check (the issue's rule).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function parseCsv(text) {
  const rows = [];
  let row = []; let cell = ''; let quoted = false;
  const source = String(text).replace(/^﻿/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((cells) => cells.some((value) => value !== ''));
  return body.map((cells) => Object.fromEntries(head.map((name, index) => [name.trim(), (cells[index] ?? '').trim()])));
}

const READY = 'Готово';
const normalize = (name) => String(name ?? '').toLowerCase().replace(/ё/g, 'е').replace(/^\s*суперсет\s*(?:\([^)]*\))?\s*:?\s*/, '').replace(/\s*\+\s*/g, '+').replace(/[\s,.;:]+/g, ' ').trim();
const wholeNumber = (value) => /^\d{1,4}$/.test(String(value ?? '')) ? Number(value) : null;

// «3 круга 15-20», «3/15-15», «3*10-10», «4 круга», «3 подхода по 15 раз»: the rounds and, when the
// scheme names them, the reps of every member in its order.
export function parseScheme(scheme, memberCount) {
  const text = String(scheme ?? '').toLowerCase();
  const rounds = text.match(/(\d{1,2})\s*(?:круг|подход)/) ?? text.match(/^\s*(\d{1,2})\s*[/*xх×]/);
  const tail = rounds ? text.slice(rounds.index + rounds[0].length) : text;
  const numbers = (tail.match(/\d{1,3}/g) ?? []).map(Number);
  const reps = numbers.length === memberCount ? numbers : numbers.length === 1 ? Array(memberCount).fill(numbers[0]) : null;
  return { rounds: rounds ? Number(rounds[1]) : null, reps };
}

// Every superset of the sheet with what the app needs, or with the reasons it cannot be loaded yet.
export function readSupersets(supersetRows, positionRows) {
  const positions = new Map(positionRows.map((row) => [row['ID позиции'], row]));
  const workoutsOfProgram = new Map();
  for (const row of positionRows) {
    const list = workoutsOfProgram.get(row['ID программы']) ?? [];
    if (!list.includes(row['ID тренировки'])) list.push(row['ID тренировки']);
    workoutsOfProgram.set(row['ID программы'], list);
  }
  const groups = new Map();
  for (const row of supersetRows) {
    if (!groups.has(row['ID суперсета'])) groups.set(row['ID суперсета'], []);
    groups.get(row['ID суперсета']).push(row);
  }
  return [...groups].map(([id, rows]) => {
    const members = [...rows].sort((a, b) => Number(a['Порядок в суперсете']) - Number(b['Порядок в суперсете']));
    const first = members[0];
    const parent = positions.get(first['ID позиции-родителя']) ?? {};
    const scheme = parseScheme(first['Кругов / схема'], members.length);
    const ownRounds = members.map((row) => wholeNumber(row['Подходов'])).filter(Boolean);
    const rounds = ownRounds.length === members.length ? Math.max(...ownRounds) : scheme.rounds;
    const reasons = [];
    if (members.length < 2) reasons.push('в суперсете меньше двух упражнений');
    const waiting = members.filter((row) => row['Статус импорта'] !== READY);
    if (waiting.length) reasons.push(`на проверке: ${waiting.map((row) => `«${row['Название компонента в программе']}»`).join(', ')}`);
    const unknown = members.filter((row) => !row['Упражнение из базы']);
    if (unknown.length) reasons.push(`нет в базе упражнений: ${unknown.map((row) => `«${row['Название компонента в программе']}»`).join(', ')}`);
    if (!rounds) reasons.push(`не понятно число кругов: «${first['Кругов / схема']}»`);
    return {
      id, reasons, rounds: rounds ? Math.min(20, rounds) : null,
      restSeconds: wholeNumber(first['Отдых после, сек']),
      program: first['ID программы'],
      workoutIndex: (workoutsOfProgram.get(first['ID программы']) ?? []).indexOf(first['ID тренировки']),
      sourceKey: [first['Исходный файл'], first['Исходный лист'], parent['Источник: столбец'] ? `c${parent['Источник: столбец']}` : ''].filter(Boolean).join('|'),
      sourceName: first['Исходное название суперсета'],
      header: first['Тип группы'].startsWith('Заголовок'),
      members: members.map((row, index) => ({
        sourceName: row['Название компонента в программе'], name: row['Упражнение из базы'],
        reps: wholeNumber(row['Повторов до']) ?? wholeNumber(row['Повторов от']) ?? scheme.reps?.[index] ?? null,
      })),
    };
  });
}

function findProgram(catalog, superset) {
  const exact = catalog.filter((program) => program.source_key === superset.sourceKey);
  if (exact.length === 1) return exact[0];
  const sheet = superset.sourceKey.split('|').slice(0, 2).join('|');
  const loose = catalog.filter((program) => String(program.source_key ?? '').split('|').slice(0, 2).join('|') === sheet);
  return loose.length === 1 ? loose[0] : null;
}

// Where the superset stands in a workout's list: [start, length] of the rows it replaces, or null.
function findRows(exercises, superset) {
  if (!superset.header) {
    const at = exercises.findIndex((exercise) => !exercise.superset_group && normalize(exercise.name) === normalize(superset.sourceName));
    return at < 0 ? null : [at, 1];
  }
  const names = superset.members.map((member) => normalize(member.sourceName));
  for (let at = 0; at + names.length <= exercises.length; at += 1) {
    if (names.every((name, offset) => normalize(exercises[at + offset].name) === name)) {
      const headed = at > 0 && /^\s*суперсет/i.test(exercises[at - 1].name) && normalize(exercises[at - 1].name) === '';
      return headed ? [at - 1, names.length + 1] : [at, names.length];
    }
  }
  return null;
}

const workoutLists = (payload) => [payload?.cycle?.workouts, ...(Array.isArray(payload?.weeks) ? payload.weeks.map((week) => week?.workouts) : [])].filter(Array.isArray);

// The plan: `loaded` and `skipped` supersets and `changes` — the new payload of every changed program.
export function planSupersetImport({ supersetRows, positionRows, catalog }) {
  const loaded = []; const skipped = [];
  const payloads = new Map();
  for (const superset of readSupersets(supersetRows, positionRows)) {
    if (superset.reasons.length) { skipped.push(superset); continue; }
    const program = findProgram(catalog, superset);
    if (!program) { skipped.push({ ...superset, reasons: [`в каталоге нет программы «${superset.sourceKey}»`] }); continue; }
    const payload = payloads.get(program.id) ?? structuredClone(program.source_payload);
    let placed = 0;
    for (const workouts of workoutLists(payload)) {
      const workout = workouts[superset.workoutIndex];
      const rows = Array.isArray(workout?.exercises) ? findRows(workout.exercises, superset) : null;
      if (!rows) continue;
      const prescription = workout.exercises[rows[0]].prescription;
      workout.exercises.splice(rows[0], rows[1], ...superset.members.map((member) => ({
        name: member.name, ...(prescription ? { prescription } : {}), superset_group: superset.id,
        ...(superset.restSeconds === null ? {} : { superset_rest_seconds: Math.min(3600, superset.restSeconds) }),
        sets: Array.from({ length: superset.rounds }, () => (member.reps ? { reps: member.reps } : {})),
      })));
      placed += 1;
    }
    if (!placed) { skipped.push({ ...superset, reasons: [`в программе «${program.name}» не найдена строка «${superset.sourceName}»`] }); continue; }
    payloads.set(program.id, payload);
    loaded.push({ ...superset, programName: program.name });
  }
  return { loaded, skipped, changes: [...payloads].map(([id, source_payload]) => ({ id, source_payload })) };
}

export function formatReport({ loaded, skipped }) {
  const line = (superset) => `${superset.id} · ${superset.members.map((member) => member.name || member.sourceName).join(' + ')}`;
  return [
    '# Импорт суперсетов', '',
    `Всего в таблице: ${loaded.length + skipped.length}. Загрузится: ${loaded.length}. Пропущено: ${skipped.length}.`, '',
    '## Загрузится', '',
    ...(loaded.length ? loaded.map((superset) => `- ${line(superset)} — ${superset.programName}, ${superset.rounds} кр.${superset.members.some((member) => !member.reps) ? ' (повторения не указаны)' : ''}`) : ['Ничего.']), '',
    '## Пропущено', '',
    ...(skipped.length ? skipped.map((superset) => `- ${line(superset)} — ${superset.reasons.join('; ')}`) : ['Ничего.']), '',
  ].join('\n');
}

export function formatSql(changes) {
  return changes.map(({ id, source_payload }) => {
    const json = JSON.stringify(source_payload);
    if (json.includes('$superset$')) throw new Error('Payload contains the quoting tag');
    return `update public.catalog_programs set source_payload = $superset$${json}$superset$::jsonb, updated_at = now() where id = '${id}';`;
  }).join('\n') + (changes.length ? '\n' : '');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const option = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? null : process.argv[at + 1]; };
  const files = { supersets: option('supersets'), positions: option('positions'), catalog: option('catalog') };
  if (Object.values(files).some((file) => !file)) { console.error('Usage: node scripts/import-supersets.mjs --supersets <csv> --positions <csv> --catalog <json> [--out <folder>]'); process.exit(1); }
  const plan = planSupersetImport({
    supersetRows: parseCsv(readFileSync(files.supersets, 'utf8')), positionRows: parseCsv(readFileSync(files.positions, 'utf8')),
    catalog: JSON.parse(readFileSync(files.catalog, 'utf8')),
  });
  const out = option('out') ?? '.';
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'supersets-import-report.md'), formatReport(plan));
  writeFileSync(join(out, 'supersets-import.sql'), formatSql(plan.changes));
  console.log(`Supersets: ${plan.loaded.length} to load, ${plan.skipped.length} skipped, ${plan.changes.length} programs changed. Nothing was applied.`);
}
