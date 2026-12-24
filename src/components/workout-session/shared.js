// What more than one part of the workout screen needs.

export const REST_PRESETS = [30, 60, 90, 120];

export function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${value}T12:00:00`));
}
export function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return [Math.floor(safe / 3600), Math.floor((safe % 3600) / 60), safe % 60].map((v) => String(v).padStart(2, '0')).join(':');
}
