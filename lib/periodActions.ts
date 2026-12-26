/**
 * Starting and ending a period from Today or the Calendar. Pure: takes the
 * recorded list and returns a new one, so the rules can be checked without a
 * screen. Nothing already recorded is changed except the period being ended.
 */
import { diffDays, parseDate } from './cycle';
import type { Period } from './types';

/** After this many days without an end, a period is treated as "end not recorded", not still going. */
export const STILL_GOING_DAYS = 10;

const isPeriod = (p: Period) => p.kind !== 'spotting';
const daysBetween = (a: string, b: string) => diffDays(parseDate(a), parseDate(b));
const latest = (periods: readonly Period[], today: string) =>
  periods.filter((p) => isPeriod(p) && p.start_date <= today).sort((a, b) => (a.start_date < b.start_date ? 1 : -1))[0];

/** The period that has started and has no end recorded yet, if it is recent enough to still be going. */
export function openPeriod(periods: readonly Period[], today: string): Period | null {
  const last = latest(periods, today);
  return last && !last.end_date && daysBetween(last.start_date, today) <= STILL_GOING_DAYS ? last : null;
}

export type StartProblem = 'future' | 'inside' | 'too_close';

/** Why a start date cannot be recorded, or null when it can. */
export function startProblem(periods: readonly Period[], date: string, today: string): StartProblem | null {
  if (date > today) return 'future';
  for (const p of periods.filter(isPeriod)) {
    if (date >= p.start_date && date <= (p.end_date ?? p.start_date)) return 'inside';
    // Two starts within days of each other are one period entered twice
    if (Math.abs(daysBetween(p.start_date, date)) < STILL_GOING_DAYS) return 'too_close';
  }
  return null;
}

export const START_PROBLEM_TEXT: Record<StartProblem, string> = {
  future: 'That day has not arrived yet.',
  inside: 'That day is already part of a recorded period.',
  too_close: 'That is very close to a period you already recorded. You can change its dates in the Calendar.',
};

export const startPeriod = (periods: readonly Period[], date: string): Period[] =>
  [...periods, { start_date: date, end_date: null, kind: 'period', end_state: 'ongoing', flow_level: null }];

export const endPeriod = (periods: readonly Period[], period: Period, date: string): Period[] =>
  periods.map((p) => (p === period ? { ...p, end_date: date, end_state: 'ended' as const } : p));

/** Which of the two Today offers, if either. */
export function todayAction(periods: readonly Period[], today: string): 'start' | 'end' | null {
  if (openPeriod(periods, today)) return 'end';
  return startProblem(periods, today, today) === null ? 'start' : null;
}
