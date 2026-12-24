// The period filter of «Статистика»: a week, a month or a year around a day.

export const PERIOD_TYPES = [
  { key: 'year', label: 'Год' },
  { key: 'month', label: 'Месяц' },
  { key: 'week', label: 'Неделя' },
];

export const ALL_TIME_BOUNDS = { start: new Date(1970, 0, 1, 12), end: new Date(2999, 11, 31, 12) };

export function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromKey(value) {
  const [year, month, day] = String(value || '').slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day, 12, 0, 0);
}

function startOfWeek(date) {
  const result = new Date(date);
  const day = result.getDay() === 0 ? 6 : result.getDay() - 1;
  result.setDate(result.getDate() - day);
  return result;
}

export function periodBounds(type, anchorKey) {
  const anchor = dateFromKey(anchorKey);
  let start;
  let end;
  let label;
  if (type === 'year') {
    start = new Date(anchor.getFullYear(), 0, 1, 12);
    end = new Date(anchor.getFullYear(), 11, 31, 12);
    label = String(anchor.getFullYear());
  } else if (type === 'week') {
    start = startOfWeek(anchor);
    end = new Date(start);
    end.setDate(end.getDate() + 6);
    const formatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
    label = `${formatter.format(start)} — ${formatter.format(end)} ${end.getFullYear()}`;
  } else {
    start = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
    end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12);
    label = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(anchor);
  }
  return { start, end, label };
}

// The same day so many months away, or the last day of that month when it is shorter (#325):
// the 31st plus a month is the 30th of the next one, not the 1st of the one after it.
function monthsAway(date, months) {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1, 12);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0, 12).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

export function shiftPeriod(anchorKey, type, delta) {
  const anchor = dateFromKey(anchorKey);
  if (type === 'week') {
    anchor.setDate(anchor.getDate() + delta * 7);
    return dateKey(anchor);
  }
  return dateKey(monthsAway(anchor, type === 'year' ? delta * 12 : delta));
}

export function inBounds(value, bounds) {
  if (!value) return false;
  const date = dateFromKey(value);
  return date >= bounds.start && date <= bounds.end;
}

export function filterDataset(data, bounds) {
  if (!data) return { sessions: [], exercises: [], sets: [] };
  const sessions = data.sessions.filter((item) => inBounds(item.date, bounds));
  const ids = new Set(sessions.map((item) => item.id));
  return {
    sessions,
    exercises: data.exercises.filter((item) => ids.has(item.sessionId)),
    sets: data.sets.filter((item) => ids.has(item.sessionId)),
  };
}
