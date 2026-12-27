// Calendar periods for sales reports. The shop is in Accra, which is UTC all
// year, so a business day is a UTC day. Weeks run Monday to Sunday.
// Pure date arithmetic with no imports: the Reports page bundles this same file.
export const PERIODS = ['day', 'week', 'month'];
const DAY_MS = 86400000;
const start = day => Date.parse(`${day}T00:00:00.000Z`);
export const isoDay = value => new Date(value).toISOString().slice(0, 10);
export const addDays = (day, amount) => isoDay(start(day) + amount * DAY_MS);
export function validDay(day) {
  return typeof day === 'string' && /^2\d{3}-\d{2}-\d{2}$/.test(day) && Number.isFinite(start(day)) && isoDay(start(day)) === day;
}
// `from` is the first day and `next` is the day after the last one.
export function periodRange(period, day) {
  if (period === 'day') return { from: day, to: day, next: addDays(day, 1) };
  let from;
  let next;
  if (period === 'week') {
    from = addDays(day, -((new Date(start(day)).getUTCDay() + 6) % 7));
    next = addDays(from, 7);
  } else {
    from = `${day.slice(0, 7)}-01`;
    next = `${addDays(from, 31).slice(0, 7)}-01`;
  }
  return { from, to: addDays(next, -1), next };
}
export const previousRange = (period, day) => periodRange(period, addDays(periodRange(period, day).from, -1));
export function daysIn({ from, next }) {
  return Array.from({ length: Math.round((start(next) - start(from)) / DAY_MS) }, (_, i) => addDays(from, i));
}
// Where the comparison stops. A finished period is compared with the whole one
// before it; one still running only with the same point in the one before.
export function comparisonEnd(range, previous, at) {
  if (at >= start(range.next)) return start(previous.next);
  return Math.min(start(previous.next), start(previous.from) + Math.max(0, at - start(range.from)));
}
