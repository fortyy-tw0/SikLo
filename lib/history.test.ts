import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCycleView } from './cycleView';
import { completeCycles, cycleRecords, rangeIn, regularity, summariseRange, symptomHistory, windowInHistory } from './history';
import { emptyEntry, type DayEntry } from './tracking';
import type { Period } from './types';

const p = (start: string, days: number | null = 5, kind: Period['kind'] = 'period'): Period => ({
  start_date: start,
  end_date: days === null ? null : new Date(new Date(start + 'T00:00:00Z').getTime() + (days - 1) * 86_400_000).toISOString().slice(0, 10),
  kind, end_state: 'ended', flow_level: null,
});
const PERIODS = ['2026-07-02', '2026-07-30', '2026-08-28', '2026-09-25', '2026-10-23'].map((s) => p(s));
const today = '2026-11-02';
const view = buildCycleView(PERIODS, today, null, {});
const e = (over: Partial<DayEntry>): DayEntry => ({ ...emptyEntry(), ...over });

test('cycles run start to start, and the last one is still open', () => {
  const c = cycleRecords(PERIODS, today);
  assert.deepEqual(c.map((x) => x.length), [28, 29, 28, 28, null]);
  assert.equal(c[0].end, '2026-07-29');
  assert.equal(c.at(-1)!.end, null);
});

test('spotting, future dates and duplicate starts never make a cycle', () => {
  const c = cycleRecords([...PERIODS, p('2026-08-10', 1, 'spotting'), p('2026-12-01'), p('2026-07-30', 4)], today);
  assert.equal(c.length, 5);
});

test('a missing end date stays unknown rather than guessed', () => {
  assert.equal(cycleRecords([p('2026-10-23', null)], today)[0].periodDays, null);
});

test('a gap too long to be one cycle is left out of the comparison', () => {
  const c = cycleRecords([p('2026-01-01'), p('2026-06-01'), p('2026-06-29')], today);
  assert.equal(c[0].usable, false);
  assert.deepEqual(completeCycles(c).map((x) => x.length), [28]);
});

test('days in past cycles are placed by that cycle, not the current one', () => {
  const c = cycleRecords(PERIODS, today);
  assert.equal(windowInHistory(c, view, '2026-09-26'), 'period');
  assert.equal(windowInHistory(c, view, '2026-09-23'), 'before-period');
  assert.equal(windowInHistory(c, view, '2026-09-10'), 'mid-cycle');
  assert.equal(windowInHistory(c, view, '2026-09-04'), 'after-period');
  assert.equal(windowInHistory(c, view, '2026-06-01'), null); // before anything recorded
});

test('regularity needs three cycles, and never calls a wide spread regular', () => {
  assert.equal(regularity([28, 28]).verdict, 'unknown');
  assert.equal(regularity([28, 30, 29]).verdict, 'steady');
  assert.equal(regularity([26, 32, 29]).verdict, 'fairly-steady');
  assert.equal(regularity([25, 40, 28]).verdict, 'irregular');
  assert.equal(regularity([40, 41, 40]).outsideTypical, 3);
  assert.equal(regularity([28, 28, 56, 28]).possibleMissed, 56);
  assert.equal(regularity([38, 40, 45]).possibleMissed, null);
});

test('a range reports what was logged and how much of it was logged at all', () => {
  const entries = {
    '2026-10-01': e({ symptoms: ['Cramps'], note: 'long day' }), '2026-10-05': e({ symptoms: ['Cramps', 'Logged earlier'], moods: ['Calm'] }),
    '2026-11-01': e({ symptoms: ['Acne'] }),
  };
  const s = summariseRange(entries, '2026-10-01', '2026-10-31');
  assert.equal(s.daysLogged, 2);
  assert.deepEqual(s.symptoms, [{ name: 'Cramps', dates: ['2026-10-01', '2026-10-05'] }]);
  assert.deepEqual(s.notes, [{ date: '2026-10-01', note: 'long day' }]);
});

test('stretches of time are read out of a question', () => {
  const r = (q: string) => rangeIn(q, PERIODS, today);
  assert.deepEqual(r('last month'), { from: '2026-10-01', to: '2026-10-31', label: 'in October 2026' });
  assert.deepEqual(r('this month'), { from: '2026-11-01', to: today, label: 'in November 2026' });
  assert.deepEqual(r('in december'), { from: '2025-12-01', to: '2025-12-31', label: 'in December 2025' });
  assert.equal(r('my last cycle')!.from, '2026-09-25');
  assert.equal(r('my last cycle')!.to, '2026-10-22');
  assert.equal(r('this cycle')!.from, '2026-10-23');
  assert.equal(r('during my last period')!.to, '2026-10-27');
  assert.equal(r('yesterday')!.from, '2026-11-01');
  assert.equal(r('may i ask something'), null);
  // January asks about the December before it
  assert.equal(rangeIn('last month', [], '2027-01-05')!.from, '2026-12-01');
});

test('a symptom is counted per cycle, against only the cycles that have logs', () => {
  const entries = { '2026-08-28': e({ symptoms: ['Cramps'] }), '2026-09-25': e({ symptoms: ['Cramps'] }), '2026-10-25': e({ moods: ['Calm'] }) };
  const h = symptomHistory(entries, PERIODS, view, today, 'Cramps');
  assert.equal(h.dates.length, 2);
  assert.equal(h.cyclesWith, 2);
  assert.equal(h.cyclesLogged, 3);
  assert.equal(h.window, 'period');
  assert.deepEqual(h.perCycle.map((c) => c.days), [1, 1, 0]);
});
