// Calendar helpers pinned to Vietnam time. Servers run in UTC, so "today" and
// "this week" must be computed in the users' timezone, not the machine's.

export const TZ = "Asia/Ho_Chi_Minh";

const keyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** "YYYY-MM-DD" for the Vietnam calendar day containing `date`. */
export function dayKey(date: Date) {
  return keyFormat.format(date);
}

function keyToUtc(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function utcToKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Day key shifted by whole days. */
export function addDays(key: string, days: number) {
  const date = keyToUtc(key);
  date.setUTCDate(date.getUTCDate() + days);
  return utcToKey(date);
}

/** Monday of the week containing the given day key (weeks run Monday–Sunday). */
export function weekStart(key: string) {
  const date = keyToUtc(key);
  return addDays(key, -((date.getUTCDay() + 6) % 7));
}

/** "25/10" from a day key. */
export function shortDate(key: string) {
  const [, m, d] = key.split("-");
  return `${Number(d)}/${Number(m)}`;
}
