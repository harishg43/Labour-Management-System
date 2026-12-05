import { getLanguage } from './i18n';

/**
 * Date & Sunday-to-Saturday Week Utilities.
 * All date strings use local YYYY-MM-DD to avoid UTC timezone off-by-one shifts.
 */

export const WEEK_DAYS = [
  { index: 0, short: 'Sun', full: 'Sunday' },
  { index: 1, short: 'Mon', full: 'Monday' },
  { index: 2, short: 'Tue', full: 'Tuesday' },
  { index: 3, short: 'Wed', full: 'Wednesday' },
  { index: 4, short: 'Thu', full: 'Thursday' },
  { index: 5, short: 'Fri', full: 'Friday' },
  { index: 6, short: 'Sat', full: 'Saturday' },
];

/**
 * Parse a YYYY-MM-DD string (or Date) into a local midnight Date object.
 * @param {string|Date} input
 * @returns {Date}
 */
export function parseLocalDate(input) {
  if (input instanceof Date) {
    return new Date(input.getFullYear(), input.getMonth(), input.getDate());
  }
  if (typeof input === 'string') {
    const clean = input.slice(0, 10);
    const [y, m, d] = clean.split('-').map(Number);
    if (y && m && d) {
      return new Date(y, m - 1, d);
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Format a Date or YYYY-MM-DD as YYYY-MM-DD.
 * @param {Date|string} input
 * @returns {string}
 */
export function toISODate(input = new Date()) {
  const d = parseLocalDate(input);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format a Date or YYYY-MM-DD as DD/MM/YYYY (e.g. 29/11/2026).
 * @param {Date|string} input
 * @returns {string}
 */
export function formatDisplayDate(input) {
  if (!input) return '-';
  const d = parseLocalDate(input);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Add days to a date and return YYYY-MM-DD.
 * @param {Date|string} input
 * @param {number} days
 * @returns {string}
 */
export function addDaysISO(input, days) {
  const d = parseLocalDate(input);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/**
 * Get the Sunday-to-Saturday week range containing the given date.
 * Example: Mon 30/11/2026 -> Sunday 29/11/2026 to Saturday 05/12/2026.
 *
 * @param {Date|string} referenceDate
 * @returns {{
 *   startDate: string,
 *   endDate: string,
 *   startDisplay: string,
 *   endDisplay: string,
 *   label: string,
 *   days: Array<{ date: string, display: string, shortDay: string, fullDay: string, dayIndex: number }>
 * }}
 */
export function getSundayToSaturdayWeek(referenceDate = new Date()) {
  const d = parseLocalDate(referenceDate);
  const dayOfWeek = d.getDay(); // 0 = Sunday, 6 = Saturday
  const sunday = new Date(d);
  sunday.setDate(d.getDate() - dayOfWeek);

  const days = WEEK_DAYS.map((meta, idx) => {
    const cur = new Date(sunday);
    cur.setDate(sunday.getDate() + idx);
    const iso = toISODate(cur);
    return {
      date: iso,
      display: formatDisplayDate(cur),
      shortDisplay: `${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth() + 1).padStart(2, '0')}`,
      shortDay: meta.short,
      fullDay: meta.full,
      dayIndex: idx,
    };
  });

  const startDate = days[0].date;
  const endDate = days[6].date;
  const startDisplay = days[0].display;
  const endDisplay = days[6].display;

  return {
    startDate,
    endDate,
    startDisplay,
    endDisplay,
    label: `Sun ${startDisplay} – Sat ${endDisplay}`,
    days,
  };
}

/**
 * Generate a list of recent Sunday-to-Saturday weeks for quick selection.
 * @param {number} count
 * @param {Date|string} fromDate
 */
export function getRecentWeeks(count = 16, fromDate = new Date()) {
  const current = getSundayToSaturdayWeek(fromDate);
  const weeks = [];
  for (let i = 0; i < count; i += 1) {
    const startISO = addDaysISO(current.startDate, -7 * i);
    const week = getSundayToSaturdayWeek(startISO);
    weeks.push({
      ...week,
      isCurrent: i === 0,
    });
  }
  return weeks;
}

/**
 * Format YYYY-MM into Month Year (e.g. "2026-11" -> "November 2026").
 * @param {string} yyyyMm
 * @returns {string}
 */
export function formatMonthYear(
  yyyyMm,
  locale = getLanguage() === 'ta' ? 'ta-IN' : 'en-IN'
) {
  if (!yyyyMm || yyyyMm.length < 7) return yyyyMm || '-';
  const [y, m] = yyyyMm.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}
