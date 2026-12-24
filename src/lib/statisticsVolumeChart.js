// The chart «Тоннаж по тренировкам» (#326): its scale and which bars carry their date.

const ROUND_STEPS = [1, 2, 2.5, 5, 10];

/**
 * The scale starts at zero, so a bar is as tall as its tonnage: 500 kg is half of 1 000 kg.
 * It ends at a round number at or above the heaviest workout and has two to five round marks.
 */
export function volumeScale(values) {
  const heaviest = Math.max(0, ...values.map(Number).filter(Number.isFinite));
  if (heaviest <= 0) return { max: 100, ticks: [100, 50, 0] };
  const rough = heaviest / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  // Whole kilograms: a mark is never «2.5».
  const step = Math.max(1, Math.ceil(ROUND_STEPS.map((round) => round * power).find((round) => round >= rough)));
  const marks = Math.ceil(heaviest / step);
  return { max: marks * step, ticks: Array.from({ length: marks + 1 }, (_, index) => (marks - index) * step) };
}

/** Up to this many dates stand side by side under the bars on a phone. */
export const DATES_SIDE_BY_SIDE = 6;

/**
 * A date stands under its own bar. With more bars than dates that fit, every second bar is dated,
 * counted from the last workout, which always has its date.
 */
export function barHasDate(index, count) {
  if (count <= DATES_SIDE_BY_SIDE) return true;
  return (count - 1 - index) % 2 === 0;
}
