import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageCycle, averagePeriod, buildCycleView, daysEitherWay, ringFor, variation } from './cycleView';
import type { Period } from './types';

const p = (start: string, days = 5): Period => {
  const end = new Date(new Date(start + 'T00:00:00Z').getTime() + (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { start_date: start, end_date: end, kind: 'period', end_state: 'ended', flow_level: null };
};
// Starts 28, 29, 28, 28 days apart -> median 28, and 3 days either way
const REGULAR = ['2026-07-02', '2026-07-30', '2026-08-28', '2026-09-25', '2026-10-23'].map((s) => p(s));

test('no periods -> no view', () => {
  assert.equal(buildCycleView([], '2026-11-02', null), null);
});

test('not enough cycles -> tracking, no dates claimed', () => {
  const v = buildCycleView([p('2026-10-01')], '2026-10-10', null)!;
  assert.equal(v.cycleDay, 10);
  assert.equal(v.phase, 'Tracking');
  assert.equal(v.next, null);
  assert.equal(v.fertile, null);
  assert.equal(v.confidence, null);
});

test('during the period', () => {
  const v = buildCycleView(REGULAR, '2026-10-25', null)!;
  assert.equal(v.cycleDay, 3);
  assert.equal(v.phase, 'Period');
});

test('regular cycles: estimate from the backend engine, fertile window before ovulation', () => {
  const v = buildCycleView(REGULAR, '2026-11-02', null)!;
  assert.equal(v.cycleDay, 11);
  assert.equal(v.length, 28);
  assert.deepEqual(v.next, { likely: '2026-11-20', from: '2026-11-17', to: '2026-11-23' });
  assert.equal(v.ovulationDay, 14);
  assert.deepEqual(v.fertile, [9, 14]);
  assert.equal(v.phase, 'Fertile window');
  assert.equal(v.confidence, 2); // four matching cycles are not enough for "high"
});

test('phases across the cycle', () => {
  assert.equal(buildCycleView(REGULAR, '2026-10-30', null)!.phase, 'Follicular'); // day 8
  assert.equal(buildCycleView(REGULAR, '2026-11-10', null)!.phase, 'Luteal'); // day 19
  assert.equal(buildCycleView(REGULAR, '2026-11-23', null)!.phase, 'Luteal'); // last day of the range
  assert.equal(buildCycleView(REGULAR, '2026-11-24', null)!.phase, 'Late');
});

test('confirmed ovulation moves the next period, give or take 2 days', () => {
  const ov = { cycle_start: '2026-10-23', day: 16, signs: ['lh', 'bbt'] as const };
  const v = buildCycleView(REGULAR, '2026-11-08', { ...ov, signs: [...ov.signs] })!;
  assert.equal(v.length, 30);
  assert.deepEqual(v.next, { likely: '2026-11-22', from: '2026-11-20', to: '2026-11-24' });
  assert.equal(v.ovulationDay, 16);
  assert.equal(v.confidence, 3);
  // one sign -> medium
  assert.equal(buildCycleView(REGULAR, '2026-11-08', { cycle_start: '2026-10-23', day: 16, signs: ['cm'] })!.confidence, 2);
});

test('the range allows for luck in a short history, and never shrinks below what was recorded', () => {
  assert.equal(daysEitherWay([28, 28, 28], 28), 3);
  assert.equal(daysEitherWay([28, 28, 28, 28, 28, 28], 28), 2);
  assert.ok(daysEitherWay([24, 31, 28], 28) > 3);
  assert.equal(daysEitherWay([28, 28, 60], 28), 7); // one missing date does not make the range useless
  const seven = ['2026-04-01', '2026-04-29', '2026-05-27', '2026-06-24', '2026-07-22', '2026-08-19', '2026-09-16'].map((s) => p(s));
  assert.equal(buildCycleView(seven, '2026-09-20', null)!.confidence, 3);
  const wide = buildCycleView(['2026-05-01', '2026-05-25', '2026-06-22', '2026-08-01'].map((s) => p(s)), '2026-08-05', null)!;
  assert.deepEqual(wide.prediction.cycle_range, [24, 40]);
  assert.ok(wide.next!.from <= '2026-08-25' && wide.next!.to >= '2026-09-10');
});

test('ovulation confirmed for an earlier cycle is ignored', () => {
  const v = buildCycleView(REGULAR, '2026-11-02', { cycle_start: '2026-09-25', day: 14, signs: ['lh'] })!;
  assert.equal(v.confirmed, null);
  assert.equal(v.next?.likely, '2026-11-20');
});

test('confirming ovulation works before 3 cycles exist', () => {
  const v = buildCycleView([p('2026-10-01')], '2026-10-20', { cycle_start: '2026-10-01', day: 15, signs: ['lh'] })!;
  assert.equal(v.next?.likely, '2026-10-30');
  assert.equal(v.phase, 'Luteal');
});

test('health flags: long cycles, variation, long period; none for regular cycles', () => {
  assert.deepEqual(buildCycleView(REGULAR, '2026-11-02', null)!.flags, []);
  const starts = ['2026-01-01', '2026-02-01', '2026-03-09', '2026-04-07', '2026-05-15', '2026-06-17', '2026-07-21'];
  const irregular = starts.map((s, i) => p(s, i === 2 ? 9 : 5));
  const v = buildCycleView(irregular, '2026-07-25', null)!;
  const titles = v.flags.map((f) => f.title);
  assert.deepEqual(v.cycles, [31, 36, 29, 38, 33, 34]);
  assert.ok(titles.includes('2 of your last 6 cycles were over 35 days'));
  assert.ok(titles.includes('Your cycle length varies by 9 days'));
  assert.ok(titles.includes('A period lasted more than 7 days'));
  assert.ok(v.flags.every((f) => f.key.endsWith('@2026-07-21')));
});

test('a long gap is excluded from trends and flagged as missing data', () => {
  const v = buildCycleView(['2026-01-01', '2026-01-29', '2026-06-06', '2026-07-04', '2026-08-01'].map((s) => p(s)), '2026-08-05', null)!;
  assert.deepEqual(v.cycles, [28, 28, 28]);
  assert.ok(v.flags.some((f) => f.title === 'Some period dates may be missing'));
});

test('trend numbers', () => {
  const v = buildCycleView(REGULAR, '2026-11-02', null)!;
  assert.equal(averageCycle(v), 28);
  assert.equal(averagePeriod(v), 5);
  assert.equal(variation(v), 1);
});

test('spotting and future-dated periods do not move the current cycle', () => {
  const extra: Period[] = [{ ...p('2026-10-28', 1), kind: 'spotting' }, p('2026-12-01')];
  const v = buildCycleView([...REGULAR, ...extra], '2026-11-02', null)!;
  assert.equal(v.cycleStart, '2026-10-23');
});

const open = (start: string): Period => ({ start_date: start, end_date: null, kind: 'period', end_state: 'unknown', flow_level: null });

test('a period with no end date yet counts as the period so far', () => {
  const v = buildCycleView([open('2026-10-31')], '2026-11-02', null)!;
  assert.equal(v.cycleDay, 3);
  assert.equal(v.periodDays, 3);
  assert.equal(v.phase, 'Period');
  assert.equal(buildCycleView([open('2026-10-01')], '2026-11-02', null)!.periodDays, 7); // capped
});

test('ring: before any estimate it uses a typical 28-day guide', () => {
  const r = ringFor(buildCycleView([open('2026-10-31')], '2026-11-02', null)!);
  assert.deepEqual(r, { days: 28, scale: 'typical', periodDays: 3, fertile: null, ovulationDay: null, todayDay: 3 });
});

test('ring: stretches when today is past the guide', () => {
  assert.equal(ringFor(buildCycleView([p('2026-09-01')], '2026-10-10', null)!).days, 40);
});

test('ring: uses the average cycle when there is history but no estimate yet', () => {
  const r = ringFor(buildCycleView([p('2026-08-01'), p('2026-09-02'), p('2026-10-05')], '2026-10-10', null)!);
  assert.equal(r.scale, 'average');
  assert.equal(r.days, 33);
  assert.equal(r.todayDay, 6);
});

test('ring: with an estimate it is the predicted cycle; a late today stays at the end', () => {
  const r = ringFor(buildCycleView(REGULAR, '2026-11-02', null)!);
  assert.deepEqual(r, { days: 28, scale: 'estimate', periodDays: 5, fertile: [9, 14], ovulationDay: 14, todayDay: 11 });
  assert.equal(ringFor(buildCycleView(REGULAR, '2026-11-22', null)!).todayDay, 28);
});

test('estimates can be turned off (pregnancy, postpartum): no dates, no confirmed ovulation', () => {
  const ov = { cycle_start: '2026-10-23', day: 14, signs: ['lh' as const] };
  const v = buildCycleView(REGULAR, '2026-11-02', ov, { estimate: false })!;
  assert.equal(v.estimateOff, true);
  assert.equal(v.next, null);
  assert.equal(v.fertile, null);
  assert.equal(v.confirmed, null);
  assert.equal(v.confidence, null);
  assert.equal(v.phase, 'Tracking');
  assert.ok(v.cycles.length > 0); // history and trends still shown
});
