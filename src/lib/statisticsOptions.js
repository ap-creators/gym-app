// The sections of «Статистика» and what can be measured, photographed and kept in «Избранное».

export const SECTION_TABS = [
  { key: 'favorites', label: 'Избранное' },
  { key: 'workouts', label: 'Тренировки' },
  { key: 'measurements', label: 'Замеры' },
  { key: 'photos', label: 'Фото' },
];

export const MEASUREMENT_FIELDS = [
  { key: 'weight', label: 'Вес', unit: 'кг' },
  { key: 'waist', label: 'Талия', unit: 'см' },
  { key: 'chest', label: 'Грудь', unit: 'см' },
  { key: 'glutes', label: 'Ягодицы', unit: 'см' },
  { key: 'thighs', label: 'Бёдра', unit: 'см' },
  { key: 'arm', label: 'Рука', unit: 'см' },
  { key: 'shoulders', label: 'Плечи', unit: 'см' },
  { key: 'neck', label: 'Шея', unit: 'см' },
  { key: 'calf', label: 'Икра', unit: 'см' },
  { key: 'forearm', label: 'Предплечье', unit: 'см' },
];

export const PHOTO_ANGLES = [
  { key: 'front', label: 'Анфас' },
  { key: 'back', label: 'Сзади' },
  { key: 'side', label: 'Сбоку' },
];

// Ten days of three angles. The number comes from the time the photos lay in the memory of the
// phone; they are files of the storage now (#204), and the number stays until the owner changes it.
export const PHOTO_LIMIT = 30;

// The photo a new one may take the place of when no more fit (#327): the earliest day that is not
// the day being filled, and on it the same angle when it is there.
export function oldestPhoto(photos, date, angle) {
  const others = photos.filter((item) => item.date !== date);
  const earliest = others.reduce((day, item) => (!day || item.date < day ? item.date : day), '');
  const ofDay = others.filter((item) => item.date === earliest);
  const at = (key) => ofDay.find((item) => (item.angle || 'front') === key);
  return at(angle) || PHOTO_ANGLES.map((option) => at(option.key)).find(Boolean) || null;
}

export const FAVORITE_OPTIONS = [
  { id: 'workouts.count', group: 'Тренировки', label: 'Количество тренировок' },
  { id: 'workouts.duration', group: 'Тренировки', label: 'Общее время' },
  { id: 'workouts.volume', group: 'Тренировки', label: 'Тоннаж' },
  { id: 'workouts.sets', group: 'Тренировки', label: 'Рабочие подходы' },
  { id: 'workouts.avgDuration', group: 'Тренировки', label: 'Среднее время тренировки' },
  { id: 'workouts.avgVolume', group: 'Тренировки', label: 'Средний тоннаж тренировки' },
  { id: 'workouts.avgSets', group: 'Тренировки', label: 'Среднее количество подходов' },
  { id: 'workouts.volumeChart', group: 'Тренировки', label: 'График тоннажа' },
  { id: 'workouts.strength', group: 'Тренировки', label: 'Силовые показатели' },
  ...MEASUREMENT_FIELDS.map((field) => ({ id: `measurements.${field.key}`, group: 'Замеры', label: field.label })),
];
