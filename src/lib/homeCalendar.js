// #237: which dates of the home calendar carry a workout dot.
// Pure helper: no Supabase and no React here, so tests can run it.

// A dot means «done» or «still ahead». A missed workout gets none, whether it was skipped on
// purpose («Пропустить», an abandoned session) or its day passed without training; neither does
// a cancelled one. `todayKey` is a local YYYY-MM-DD date, as `scheduled_date` is.
export function calendarWorkoutDates(rows, todayKey) {
  const dates = (rows ?? [])
    .filter((row) => row?.scheduled_date
      && (row.status === 'completed' || (row.status === 'scheduled' && row.scheduled_date >= todayKey)))
    .map((row) => row.scheduled_date);
  return [...new Set(dates)];
}
