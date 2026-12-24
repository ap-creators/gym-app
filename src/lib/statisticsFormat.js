// How «Статистика» writes time, tonnage, dates and weights.

export function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours > 0) return `${hours} ч ${minutes} мин`;
  return `${minutes} мин`;
}

export function formatCompactDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const hours = total / 3600;
  return hours >= 10 ? `${Math.round(hours)} ч` : `${Math.round(hours * 10) / 10} ч`;
}

export function formatVolume(value) {
  const number = Math.round(Number(value || 0));
  if (number >= 1_000_000) return `${Math.round(number / 100_000) / 10} млн кг`;
  if (number >= 1_000) return `${Math.round(number / 100) / 10} тыс. кг`;
  return `${number.toLocaleString('ru-RU')} кг`;
}

export function formatDate(value, withYear = false) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ru-RU', withYear ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }).format(new Date(`${value}T12:00:00`));
}

export function formatWeight(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}
