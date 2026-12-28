/**
 * Which reminders are due, and when. Only the phone apps can send them, because a
 * website would need a server that knows when to call.
 *
 * Off until turned on. A reminder can appear on a locked phone where anyone may read
 * it, so the words never mention periods, cycles or health. The one exception is a pill
 * reminder whose words the person wrote themselves.
 *
 * Pure: the phone's side is in nativeReminders.ts. Checked in reminders.test.ts.
 */
import { addDays, parseDate, toISO } from './cycle';
import type { CycleView } from './cycleView';
import { pillStatus, spanOn, type PillRecord, type TestReminder } from './pill';
import { isTime } from './time';

export const REMINDERS_KEY = 'siklo-reminders';

export interface ReminderSettings {
  /** Two days before the estimated range begins. */
  period: boolean;
  /** Every day at this time ("20:00"), or null. */
  daily: string | null;
}
const OFF: ReminderSettings = { period: false, daily: null };
export const DEFAULT_TIME = '20:00';

export function readReminders(raw: string | null): ReminderSettings {
  try {
    const r = JSON.parse(raw ?? 'null') as Partial<ReminderSettings> | null;
    return r ? { period: r.period === true, daily: isTime(r.daily) ? r.daily : null } : OFF;
  } catch {
    return OFF;
  }
}

export const DAYS_BEFORE = 2;
const MORNING = '09:00';
/** The daily reminder is set for this many days ahead, so it stops by itself if the app is left alone. */
export const DAYS_AHEAD = 14;
/** Longer for a pill, where stopping by itself matters more. An iPhone holds 64 at once, for everything together. */
export const PILL_DAYS_AHEAD = 30;
const MOST_TESTS = 10;

export interface Reminder { id: number; date: string; time: string; title: string; body: string }
const TITLE = 'SikLo';
const PERIOD_ID = 1, DAILY_ID = 100, PILL_ID = 200, TEST_ID = 300;
export const PILL_WORDS = 'Time for your reminder.';
export const TEST_WORDS = 'You asked for a reminder today.';

/** The reminders someone set for themselves (pill.ts). */
export interface OwnReminders { pill: PillRecord; tests: readonly TestReminder[] }

/** Everything to schedule from now on, soonest first. `now` is the local time, "HH:MM". */
export function remindersFor(s: ReminderSettings, view: CycleView | null, today: string, now: string, loggedToday: boolean, own?: OwnReminders): Reminder[] {
  const out: Reminder[] = [];
  const ahead = (date: string, time: string) => date > today || (date === today && time > now);
  if (s.period && view?.next) {
    const date = toISO(addDays(parseDate(view.next.from), -DAYS_BEFORE));
    if (ahead(date, MORNING)) out.push({ id: PERIOD_ID, date, time: MORNING, title: TITLE, body: 'A small heads-up is waiting for you.' });
  }
  if (s.daily) {
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const date = toISO(addDays(parseDate(today), i));
      if ((i === 0 && loggedToday) || !ahead(date, s.daily)) continue;
      out.push({ id: DAILY_ID + i, date, time: s.daily, title: TITLE, body: 'How was today? A few taps is enough.' });
    }
  }
  if (own) {
    for (let i = 0; i < PILL_DAYS_AHEAD; i++) {
      const date = toISO(addDays(parseDate(today), i));
      // "later" leaves out a pill already marked, a break, and a time already past
      if (pillStatus(own.pill, date, { date: today, time: now }) !== 'later') continue;
      const time = spanOn(own.pill, date)!.time;
      out.push({ id: PILL_ID + i, date, time, title: TITLE, body: own.pill.words || PILL_WORDS });
    }
    own.tests.filter((t) => !t.done && ahead(t.date, MORNING)).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, MOST_TESTS)
      .forEach((t, i) => out.push({ id: TEST_ID + i, date: t.date, time: MORNING, title: TITLE, body: TEST_WORDS }));
  }
  return out.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
}
