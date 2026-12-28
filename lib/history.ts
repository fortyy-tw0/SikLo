/**
 * Looking things up in what the person recorded: past cycles, a stretch of
 * days, one symptom over time. Every number and date the assistant quotes comes
 * from here or from cycleView.ts, never written by hand in an answer.
 *
 * Two rules hold throughout:
 *   - a day with nothing logged is "nothing recorded", never "nothing happened"
 *   - only recorded periods make cycles; estimates never appear in here
 *
 * Pure: no DOM, no storage. Checked in history.test.ts.
 */
import { addDays, diffDays, parseDate, toISO } from './cycle';
import { averageCycle, cycleDayOf, LUTEAL_DAYS, MAX_TYPICAL_PERIOD, type CycleView, TYPICAL_CYCLE, VARIATION_LIMIT } from './cycleView';
import type { DayEntry } from './tracking';
import type { Period } from './types';

/** Written by early versions that stored only the category; not a real symptom or mood name. */
export const UNNAMED = 'Logged earlier';

export type Window = 'period' | 'after-period' | 'mid-cycle' | 'before-period';

export interface CycleRecord {
  start: string;
  /** Last day of the cycle; null while it is still running. */
  end: string | null;
  /** Start to next start, in days; null while it is still running. */
  length: number | null;
  /** False when the gap is too short or long to be one cycle, so a date is probably missing. */
  usable: boolean;
  /** Recorded period length, or null when no end date was recorded. */
  periodDays: number | null;
}

/** Same bounds as the prediction engine. */
const USABLE: readonly [number, number] = [15, 90];

/** Every recorded cycle, oldest first. The last one is the cycle under way. */
export function cycleRecords(periods: readonly Period[], today: string): CycleRecord[] {
  const sorted = periods
    .filter((p) => p.kind !== 'spotting' && p.start_date <= today)
    .sort((a, b) => (a.start_date < b.start_date ? -1 : 1))
    .filter((p, i, all) => i === 0 || p.start_date !== all[i - 1].start_date);
  return sorted.map((p, i) => {
    const next = sorted[i + 1]?.start_date ?? null;
    const length = next ? diffDays(parseDate(p.start_date), parseDate(next)) : null;
    return {
      start: p.start_date,
      end: next ? toISO(addDays(parseDate(next), -1)) : null,
      length,
      usable: length === null || (length >= USABLE[0] && length <= USABLE[1]),
      periodDays: p.end_date ? cycleDayOf(p.start_date, p.end_date) : null,
    };
  });
}

export const completeCycles = (cycles: readonly CycleRecord[]) => cycles.filter((c) => c.length !== null && c.usable);

/** Which recorded cycle a date falls in. */
export const cycleFor = (cycles: readonly CycleRecord[], date: string): CycleRecord | null =>
  cycles.filter((c) => c.start <= date).at(-1) ?? null;

/**
 * Which part of its own cycle a date fell in. Finished cycles are placed by
 * their real length; the one under way by the current estimate.
 */
export function windowInHistory(cycles: readonly CycleRecord[], view: CycleView | null, date: string): Window | null {
  const cycle = cycleFor(cycles, date);
  if (!cycle || !cycle.usable) return null;
  const day = cycleDayOf(cycle.start, date);
  const current = view !== null && cycle.start === view.cycleStart;
  const periodDays = cycle.periodDays ?? view?.prediction.expected_duration ?? (current ? view.periodDays : MAX_TYPICAL_PERIOD - 2);
  if (day <= periodDays) return 'period';
  const length = cycle.length ?? (current ? view.length : null) ?? (view ? averageCycle(view) : null);
  if (length === null || day > length + 5) return null;  // nothing to measure from
  if (length - day <= 5) return 'before-period';
  const ovulation = current && view.ovulationDay ? view.ovulationDay : length - LUTEAL_DAYS;
  if (day >= ovulation - 5 && day <= ovulation + 1) return 'mid-cycle';
  return day < ovulation ? 'after-period' : 'before-period';
}

// ---------- A stretch of days ----------
export interface Tally { name: string; dates: string[] }

export interface RangeSummary {
  from: string;
  to: string;
  /** Days in the range with anything at all recorded. */
  daysLogged: number;
  symptoms: Tally[];
  moods: Tally[];
  flow: Tally[];
  pain: Tally[];
  notes: { date: string; note: string }[];
}

export function summariseRange(entries: Record<string, DayEntry>, from: string, to: string): RangeSummary {
  const dates = Object.keys(entries).filter((d) => d >= from && d <= to).sort();
  const tally = (pick: (e: DayEntry) => readonly (string | undefined)[]): Tally[] => {
    const map = new Map<string, string[]>();
    for (const d of dates) for (const v of pick(entries[d])) if (v && v !== UNNAMED) map.set(v, [...(map.get(v) ?? []), d]);
    return [...map].map(([name, on]) => ({ name, dates: on })).sort((a, b) => b.dates.length - a.dates.length);
  };
  return {
    from, to,
    daysLogged: dates.length,
    symptoms: tally((e) => e.symptoms),
    moods: tally((e) => e.moods),
    flow: tally((e) => [e.flow]),
    pain: tally((e) => [e.pain]),
    notes: dates.filter((d) => entries[d].note.trim()).map((d) => ({ date: d, note: entries[d].note.trim() })),
  };
}

export const cycleSummary = (entries: Record<string, DayEntry>, cycle: CycleRecord, today: string) =>
  summariseRange(entries, cycle.start, cycle.end ?? today);

// ---------- How regular ----------
export interface Regularity {
  /** 'unknown' until there are three complete cycles to compare. */
  verdict: 'unknown' | 'steady' | 'fairly-steady' | 'irregular';
  lengths: number[];
  shortest: number;
  longest: number;
  spread: number;
  /** Cycles outside the typical adult range, however steady they are. */
  outsideTypical: number;
  /** A length close to double the usual one often means a period was not recorded. */
  possibleMissed: number | null;
}

export const CYCLES_TO_COMPARE = 3;

export function regularity(lengths: readonly number[]): Regularity {
  const xs = [...lengths];
  const shortest = xs.length ? Math.min(...xs) : 0;
  const longest = xs.length ? Math.max(...xs) : 0;
  const spread = longest - shortest;
  const median = [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? 0;
  return {
    verdict: xs.length < CYCLES_TO_COMPARE ? 'unknown' : spread <= 4 ? 'steady' : spread <= VARIATION_LIMIT ? 'fairly-steady' : 'irregular',
    lengths: xs, shortest, longest, spread,
    outsideTypical: xs.filter((d) => d < TYPICAL_CYCLE[0] || d > TYPICAL_CYCLE[1]).length,
    possibleMissed: xs.length >= CYCLES_TO_COMPARE ? xs.find((d) => d >= 45 && d >= median * 1.75) ?? null : null,
  };
}

// ---------- One symptom over time ----------
export interface SymptomHistory {
  name: string;
  dates: string[];
  /** How many recorded cycles it appears in, of those with anything logged. */
  cyclesWith: number;
  cyclesLogged: number;
  /** Where in the cycle it usually lands, when at least two days agree on it. */
  window: Window | null;
  /** Days it was logged in each recent cycle that has logs, oldest first. */
  perCycle: { start: string; days: number; running: boolean }[];
}

export function symptomHistory(
  entries: Record<string, DayEntry>, periods: readonly Period[], view: CycleView | null, today: string,
  name: string, kind: 'symptoms' | 'moods' = 'symptoms',
): SymptomHistory {
  const cycles = cycleRecords(periods, today);
  const logged = Object.keys(entries).filter((d) => d <= today).sort();
  const dates = logged.filter((d) => entries[d][kind].includes(name));
  const withLogs = cycles.filter((c) => logged.some((d) => cycleFor(cycles, d) === c));
  const perCycle = withLogs
    .map((c) => ({ start: c.start, days: dates.filter((d) => cycleFor(cycles, d) === c).length, running: c.length === null }))
    .slice(-4);
  const counts = new Map<Window, number>();
  for (const d of dates) {
    const w = windowInHistory(cycles, view, d);
    if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return {
    name, dates, perCycle,
    cyclesWith: withLogs.filter((c) => dates.some((d) => cycleFor(cycles, d) === c)).length,
    cyclesLogged: withLogs.length,
    window: top && top[1] >= 2 && top[1] > dates.length / 2 ? top[0] : null,
  };
}

// ---------- Reading a stretch of time out of a question ----------
export interface AskedRange { from: string; to: string; label: string }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** January is Enero, and so on; the Filipino names are read as well. */
const BUWAN = ['enero', 'pebrero', 'marso', 'abril', 'mayo', 'hunyo', 'hulyo', 'agosto', 'setyembre', 'oktubre', 'nobyembre', 'disyembre'];
const monthName = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });

/** "last month", "this cycle", "in October", "yesterday"... or null when no time is named. */
export function rangeIn(question: string, periods: readonly Period[], today: string): AskedRange | null {
  const q = question.toLowerCase();
  const now = parseDate(today);
  const back = (n: number) => toISO(addDays(now, -n));
  const month = (y: number, m: number): AskedRange => {
    const from = toISO(new Date(Date.UTC(y, m, 1)));
    const last = toISO(new Date(Date.UTC(y, m + 1, 0)));
    return { from, to: last < today ? last : today, label: `in ${monthName(from)}` };
  };
  const y = now.getUTCFullYear(), m = now.getUTCMonth();

  if (/\byesterday\b|\bkahapon\b/.test(q)) return { from: back(1), to: back(1), label: 'yesterday' };
  if (/\btoday\b|\bngayon(g araw)?\b/.test(q)) return { from: today, to: today, label: 'today' };
  if (/\b(last|previous|past) month\b|\b(nakaraang|nakalipas na|noong isang) buwan\b/.test(q)) return month(y, m - 1);
  if (/\bthis month\b|\bngayong buwan\b/.test(q)) return month(y, m);
  if (/\b(last|past|this|previous) week\b|\bpast (7|seven) days\b|\b(nakaraang|nakalipas na|ngayong) linggo\b/.test(q)) return { from: back(6), to: today, label: 'in the past 7 days' };

  const cycles = cycleRecords(periods, today);
  const done = cycles.filter((c) => c.length !== null);
  if (/\b(last|previous|past|nakaraang|huling) (cycle)\b/.test(q) && done.length) {
    const c = done.at(-1)!;
    return { from: c.start, to: c.end!, label: 'in your last complete cycle' };
  }
  if (/\b(this|current|ngayong|kasalukuyang) cycle\b/.test(q) && cycles.length) return { from: cycles.at(-1)!.start, to: today, label: 'so far this cycle' };
  if (/\b(last|previous|latest|this|current|huling|nakaraang) (period|regla|mens)\b/.test(q) && cycles.length) {
    const c = cycles.at(-1)!;
    const to = c.periodDays ? toISO(addDays(parseDate(c.start), c.periodDays - 1)) : toISO(addDays(parseDate(c.start), MAX_TYPICAL_PERIOD - 1));
    return { from: c.start, to: to < today ? to : today, label: 'during your most recent period' };
  }
  const named = MONTHS.findIndex((name, i) => new RegExp(`\\b(in|during|last|for|noong|nung|of) (${name}|${BUWAN[i]})\\b`).test(q));
  if (named !== -1) return month(named > m ? y - 1 : y, named);
  return null;
}
