// Small date helpers. A "day key" is a string like "2026-12-03".
// Keys sort correctly as plain text, so "a < b" means "a is an earlier day".

const pad = (n) => String(n).padStart(2, '0');

export function keyOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function todayKey() {
  return keyOf(new Date());
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return keyOf(d);
}

// 0 = Sunday ... 6 = Saturday
export function weekday(key) {
  return parseKey(key).getDay();
}

// The Monday of the week a day is in. Weeks run from Monday to Sunday.
export function weekStart(key) {
  return addDays(key, -((weekday(key) + 6) % 7));
}

export function longDate(key) {
  return parseKey(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function weekdayName(key) {
  return parseKey(key).toLocaleDateString('en-GB', { weekday: 'long' });
}

export function monthName(year, month) {
  return new Date(year, month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

// Weekdays in the order shown in the app (Monday first).
export const WEEK = [
  { n: 1, short: 'Mon' },
  { n: 2, short: 'Tue' },
  { n: 3, short: 'Wed' },
  { n: 4, short: 'Thu' },
  { n: 5, short: 'Fri' },
  { n: 6, short: 'Sat' },
  { n: 0, short: 'Sun' },
];

export function daysLabel(days) {
  if (days.length === 7) return 'Every day';
  return WEEK.filter((d) => days.includes(d.n)).map((d) => d.short).join(', ');
}

// How many days from day a to day b (b later gives a positive number).
export function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

export function shortWeekday(key) {
  return parseKey(key).toLocaleDateString('en-GB', { weekday: 'short' });
}
