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
