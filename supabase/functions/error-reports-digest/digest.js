// Issue #213, third part: the reports of client_error_reports become tasks of the backlog.
// This file is the reasoning, free of any network: the same error told many times is one
// group, a group is one task, and a task that exists is not made twice. index.ts does the
// reading and the writing; tests/error-reports-digest.mjs runs this file under Node.

export const SIGNATURE_MARKER = 'error-signature:';
const MAX_NEW_ISSUES = 10;
// A phone that has not taken the update yet keeps telling a fixed error for a while.
const REOPEN_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

// Two reports are the same error when their texts differ only in numbers and cleaned values:
// «row 15 of 40» and «row 3 of 12», the «[id]» of one user and of another.
function normalise(message) {
  return String(message ?? '').toLowerCase().replace(/\[(?:id|email|token|number)\]/g, '#').replace(/\d+(?:[.,]\d+)?/g, '#').replace(/\s+/g, ' ').trim();
}

// FNV-1a, twice with different seeds: a short stable name for a group, no crypto needed.
function hash(text, seed) {
  let value = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16).padStart(8, '0');
}

export function signatureOf(report) {
  const text = `${report.source}\n${normalise(report.message)}`;
  return hash(text, 0x811c9dc5) + hash(text, 0x9747b28c);
}

const browserOf = (userAgent = '') => {
  const system = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android' : /Windows/.test(userAgent) ? 'Windows' : /Macintosh/.test(userAgent) ? 'macOS' : 'другое';
  const browser = /CriOS|Chrome\//.test(userAgent) && !/Edg\//.test(userAgent) ? 'Chrome' : /Edg\//.test(userAgent) ? 'Edge' : /YaBrowser/.test(userAgent) ? 'Яндекс Браузер' : /Firefox|FxiOS/.test(userAgent) ? 'Firefox' : /Safari\//.test(userAgent) ? 'Safari' : 'браузер';
  return `${system}, ${browser}`;
};

const tally = (values) => {
  const counts = new Map();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

/** Rows of the table, oldest first → groups, the most frequent first. */
export function groupReports(rows) {
  const groups = new Map();
  for (const row of rows) {
    const signature = signatureOf(row);
    const group = groups.get(signature) ?? { signature, source: row.source, rows: [] };
    group.rows.push(row);
    groups.set(signature, group);
  }
  return [...groups.values()].map(({ signature, source, rows: members }) => {
    const latest = members.at(-1);
    const when = members.map((row) => row.occurred_at || row.created_at).filter(Boolean).sort();
    return {
      signature,
      source,
      ids: members.map((row) => row.id),
      count: members.length,
      message: latest.message,
      stack: [...members].reverse().find((row) => row.stack)?.stack ?? null,
      componentStack: [...members].reverse().find((row) => row.component_stack)?.component_stack ?? null,
      firstAt: when[0] ?? null,
      lastAt: when.at(-1) ?? null,
      screens: tally(members.map((row) => row.screen)),
      builds: tally(members.map((row) => row.build && row.build.slice(0, 7))),
      devices: tally(members.map((row) => browserOf(row.user_agent ?? ''))),
      standalone: members.filter((row) => row.standalone).length,
    };
  }).sort((a, b) => b.count - a.count);
}

const SCREENS = {
  auth: 'вход', home: 'главная', training: 'тренировки', statistics: 'статистика', nutrition: 'питание', sportpit: 'спортпит',
  'workout-session': 'тренировка', 'create-program': 'конструктор программы', account: 'личный кабинет', settings: 'настройки',
  plan: 'подписка', privacy: 'политика конфиденциальности', support: 'поддержка', faq: 'частые вопросы',
};
const screenName = (screen) => SCREENS[screen] ?? screen;
const KINDS = {
  render: 'Экран не открылся',
  error: 'Ошибка в приложении',
  unhandledrejection: 'Ошибка в приложении',
  request: 'Сервер отказал',
  console: 'Сбой, который приложение обработало само',
};

/** A crash and a server fault are urgent; a refusal the app handled is ordinary work. */
export function priorityOf(group) {
  if (['render', 'error', 'unhandledrejection'].includes(group.source)) return 'P1';
  if (group.source === 'request' && /→ 5\d\d/.test(group.message)) return 'P1';
  return 'P2';
}

const times = (count) => {
  const tail = count % 100;
  const word = tail >= 11 && tail <= 14 ? 'раз' : [2, 3, 4].includes(count % 10) ? 'раза' : 'раз';
  return `${count} ${word}`;
};
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }) : 'неизвестно когда');
const list = (pairs, name = (value) => value) => pairs.map(([value, count]) => `${name(value)} (${count})`).join(', ');
// A backtick fence inside a stack would close the block of the task.
const fenced = (text) => '```\n' + String(text).replace(/```/g, "'''") + '\n```';

export function issueTitle(group) {
  const text = group.message.replace(/\s+/g, ' ').trim();
  const where = group.screens[0] ? ` (${screenName(group.screens[0][0])})` : '';
  const head = `${KINDS[group.source] ?? 'Сбой'}${where}: `;
  return head + (text.length > 110 ? `${text.slice(0, 109)}…` : text);
}

function facts(group) {
  const lines = [`- Сколько раз: **${times(group.count)}**, с ${day(group.firstAt)} по ${day(group.lastAt)}.`];
  if (group.screens.length) lines.push(`- Экран: ${list(group.screens, screenName)}.`);
  if (group.builds.length) lines.push(`- Версия сборки: ${list(group.builds)}.`);
  if (group.devices.length) lines.push(`- Устройства: ${list(group.devices)}${group.standalone ? `; с экрана «Домой»: ${group.standalone}` : ''}.`);
  return lines.join('\n');
}

export function issueBody(group, { reopenedFrom = null } = {}) {
  const priority = priorityOf(group);
  const parts = [
    `## Проблема\n${KINDS[group.source] ?? 'Сбой'}: приложение само сообщило об ошибке, пользователь о ней не писал.${reopenedFrom ? `\n\nТакая же ошибка уже закрыта в #${reopenedFrom} и появилась снова.` : ''}`,
    `## Что известно\n${facts(group)}`,
    `## Текст ошибки\n${fenced(group.message)}`,
  ];
  if (group.stack) parts.push(`## Где в коде\n${fenced(group.stack.split('\n').slice(0, 12).join('\n'))}`);
  if (group.componentStack) parts.push(`## Какой экран рисовался\n${fenced(group.componentStack.split('\n').slice(0, 8).join('\n'))}`);
  parts.push('## Что требуется\n- Найти причину по тексту ошибки и месту в коде.\n- Исправить и добавить проверку, которая ловит эту ошибку.');
  parts.push('## Критерии готовности\n- [ ] Ошибка больше не приходит в отчётах с новой версии сборки');
  parts.push(`**Приоритет:** ${priority} — ${priority === 'P1' ? 'высокий' : 'функциональность / улучшение'}.`);
  parts.push('_Создано автоматически из отчётов об ошибках приложения. Если это не ошибка, закройте задачу как «не планируется»: больше она не появится._');
  parts.push(`<!-- ${SIGNATURE_MARKER}${group.signature} -->`);
  return parts.join('\n\n');
}

export function repeatComment(group) {
  return `Ошибка повторилась.\n\n${facts(group)}`;
}

/** The signature a task was made for, or null for a task of another origin. */
export function signatureIn(body) {
  return new RegExp(`${SIGNATURE_MARKER}([0-9a-f]{16})`).exec(String(body ?? ''))?.[1] ?? null;
}

/**
 * What to do with each group, given the tasks that already carry a signature
 * (`issues`: [{ number, state, state_reason, closed_at, body }], any order).
 *   no task yet                          → a new task
 *   an open task                         → a comment with the new count
 *   closed as «не планируется»           → nothing, for good
 *   closed as done, error seen three days after it or later → a new task that names the old one
 *   closed as done, nothing since        → nothing
 * At most ten new tasks a run: the groups left over wait for the next one.
 */
export function planDigest(groups, issues) {
  const known = new Map();
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    const signature = signatureIn(issue.body);
    if (signature) known.set(signature, issue);
  }
  const plan = [];
  let created = 0;
  for (const group of groups) {
    const issue = known.get(group.signature);
    if (issue?.state === 'open') plan.push({ action: 'comment', group, issue: issue.number });
    else if (issue?.state_reason === 'not_planned') plan.push({ action: 'ignore', group, issue: issue.number });
    else if (issue && !(Date.parse(group.lastAt) > Date.parse(issue.closed_at) + REOPEN_AFTER_MS)) plan.push({ action: 'ignore', group, issue: issue.number });
    else if (created < MAX_NEW_ISSUES) { created += 1; plan.push({ action: 'create', group, reopenedFrom: issue?.number ?? null }); }
    else plan.push({ action: 'wait', group });
  }
  return plan;
}
