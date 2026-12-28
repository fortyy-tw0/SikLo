/**
 * The pill and pregnancy-test reminders someone sets for themselves. The rules come from
 * reminders.ts in the `backend` branch's siklo-backend-ts, by zhi:
 *
 *  - SikLo never suggests a time or a date. The person enters their own.
 *  - A pill not marked within two hours of its time counts as missed. It can still be
 *    marked afterwards, because people often take it and forget to say so.
 *  - A pregnancy-test reminder is never "missed". It waits until it is marked done.
 *
 * "Missed" is worked out when it is needed, not stored, so it is right even if the app
 * was closed for a week. For that, SikLo keeps the days a pill was expected (spans).
 *
 * Pure: no DOM, no storage. Checked in pill.test.ts.
 */
import { addDays, diffDays, parseDate, toISO } from './cycle';
import { isTime } from './time';

export const GRACE_MINUTES = 120;
export const HISTORY_DAYS = 30;
export const MAX_WORDS = 60;
export const MAX_NOTE = 80;

export type Answer = 'taken' | 'skipped';
export type PillStatus = Answer | 'missed' | 'due' | 'later';
/** Days a pill is expected at this time, first and last included. No last day while it is on. */
export interface PillSpan { from: string; until: string | null; time: string }
export interface PillRecord {
  spans: PillSpan[];
  days: Record<string, Answer>;
  /** Their own words for the notification, or '' for the plain ones. */
  words: string;
}
export interface TestReminder { id: string; date: string; note: string; done: boolean }
/** This moment in the person's own time zone. */
export interface Now { date: string; time: string }

export const noPill = (): PillRecord => ({ spans: [], days: {}, words: '' });
const shift = (date: string, days: number) => toISO(addDays(parseDate(date), days));
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** Minutes from a pill's time to now. Negative while it is still ahead. */
const since = (date: string, time: string, now: Now) => diffDays(parseDate(date), parseDate(now.date)) * 1440 + minutes(now.time) - minutes(time);

// ---------- Reading ----------
/** The time it is set to, and since or from when. Null when off. */
export const pillOn = (p: PillRecord): PillSpan | null => p.spans.find((s) => s.until === null) ?? null;
export const spanOn = (p: PillRecord, date: string): PillSpan | null =>
  p.spans.find((s) => s.from <= date && (s.until === null || date <= s.until)) ?? null;

/** Null on a day no pill was expected. */
export function pillStatus(p: PillRecord, date: string, now: Now): PillStatus | null {
  if (p.days[date]) return p.days[date];
  const span = spanOn(p, date);
  if (!span) return null;
  const late = since(date, span.time, now);
  return late < 0 ? 'later' : late <= GRACE_MINUTES ? 'due' : 'missed';
}

export interface PillDay { date: string; time: string | null; status: PillStatus }
const dayOf = (p: PillRecord, date: string, now: Now): PillDay | null => {
  const status = pillStatus(p, date, now);
  return status && { date, time: spanOn(p, date)?.time ?? null, status };
};

/** The pill to ask about now: today's, or last night's while it is still within its two hours. */
export function pillNow(p: PillRecord, now: Now): PillDay | null {
  const last = dayOf(p, shift(now.date, -1), now);
  return last?.status === 'due' ? last : dayOf(p, now.date, now);
}

/** Newest first. A pill whose time has not come is left out. */
export function pillHistory(p: PillRecord, now: Now, days = HISTORY_DAYS): PillDay[] {
  return Array.from({ length: days }, (_, i) => dayOf(p, shift(now.date, -i), now))
    .filter((d): d is PillDay => d !== null && d.status !== 'later');
}

export const testsDue = (tests: readonly TestReminder[], today: string): TestReminder[] =>
  tests.filter((t) => !t.done && t.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));

// ---------- Changing: each returns a new record ----------
export function markPill(p: PillRecord, date: string, answer: Answer | null): PillRecord {
  const days = { ...p.days };
  if (answer) days[date] = answer;
  else delete days[date];
  return { ...p, days };
}

/** Whether today already has its outcome, so a change must start tomorrow. */
const settled = (p: PillRecord, now: Now) => ['taken', 'skipped', 'missed'].includes(pillStatus(p, now.date, now) ?? '');
/** Ends what is on, after this day. A span that never began goes completely. */
const endAfter = (p: PillRecord, last: string): PillRecord => ({
  ...p, spans: p.spans.map((s) => (s.until === null ? { ...s, until: last } : s)).filter((s) => s.until === null || s.until >= s.from),
});

/**
 * Turns it on, or changes its time. It begins today only if today's pill is still open and
 * its new time has not long passed: setting 8 AM in the evening must not say "missed".
 */
export function setPill(p: PillRecord, time: string, words: string, now: Now): PillRecord {
  const on = pillOn(p), next = { ...p, words: words.trim().slice(0, MAX_WORDS) };
  if (on?.time === time) return next;
  if (on && on.from > now.date) return { ...next, spans: p.spans.map((s) => (s === on ? { ...s, time } : s)) };   // set to start again after a break
  const today = !settled(p, now) && since(now.date, time, now) <= GRACE_MINUTES;
  const from = today ? now.date : shift(now.date, 1);
  const ended = endAfter(next, shift(from, -1));
  return { ...ended, spans: [...ended.spans, { from, until: null, time }] };
}

/** Turns it off. Days already past keep their record. */
export const stopPill = (p: PillRecord, now: Now): PillRecord => endAfter(p, settled(p, now) ? now.date : shift(now.date, -1));

/** A break, such as the week between packs. No pill is expected until `again`, a day after today. */
export function breakPill(p: PillRecord, again: string, now: Now): PillRecord {
  const on = pillOn(p);
  if (!on || again <= now.date) return p;
  const off = stopPill(p, now);
  return { ...off, spans: [...off.spans, { from: again, until: null, time: on.time }] };
}

// ---------- What was stored may be old, damaged or from someone's backup file ----------
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
};
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '');

export function readPill(raw: unknown): PillRecord {
  if (!isObject(raw)) return noPill();
  let on = false;                                  // two at once would count each day twice
  const spans = (Array.isArray(raw.spans) ? raw.spans : []).filter((s): s is PillSpan => {
    if (!isObject(s) || !isDay(s.from) || !isTime(s.time)) return false;
    if (s.until === null) return !on && (on = true);
    return isDay(s.until) && s.until >= s.from;
  }).map(({ from, until, time }) => ({ from, until, time }));
  const days: Record<string, Answer> = {};
  for (const [date, a] of Object.entries(isObject(raw.days) ? raw.days : {})) if (isDay(date) && (a === 'taken' || a === 'skipped')) days[date] = a;
  return { spans, days, words: text(raw.words, MAX_WORDS) };
}

export function readTests(raw: unknown): TestReminder[] {
  return (Array.isArray(raw) ? raw : []).flatMap((t) => (isObject(t) && typeof t.id === 'string' && isDay(t.date)
    ? [{ id: t.id, date: t.date, note: text(t.note, MAX_NOTE), done: t.done === true }] : []));
}
