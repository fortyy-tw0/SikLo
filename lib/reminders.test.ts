import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCycleView } from './cycleView';
import { breakPill, markPill, noPill, setPill } from './pill';
import { DAYS_AHEAD, PILL_DAYS_AHEAD, readReminders, remindersFor } from './reminders';
import type { Period } from './types';

const p = (start_date: string): Period => ({ start_date, end_date: null, kind: 'period', end_state: 'unknown', flow_level: null });
const PERIODS = ['2026-07-02', '2026-07-30', '2026-08-28', '2026-09-25', '2026-10-23'].map(p);
const view = (today: string, estimate = true) => buildCycleView(PERIODS, today, null, { estimate });   // range starts November 17
const ON = { period: true, daily: null }, DAILY = { period: false, daily: '20:00' };

test('nothing is scheduled until someone turns it on', () => {
  assert.deepEqual(remindersFor(readReminders(null), view('2026-11-02'), '2026-11-02', '08:00', false), []);
  assert.deepEqual(readReminders('not json'), { period: false, daily: null });
  assert.deepEqual(readReminders('{"period":"yes","daily":"25:00"}'), { period: false, daily: null });
});
test('the period reminder comes two days before the range, once, and never late', () => {
  const [r, ...rest] = remindersFor(ON, view('2026-11-02'), '2026-11-02', '08:00', false);
  assert.deepEqual([r.date, r.time, rest.length], ['2026-11-15', '09:00', 0]);
  assert.deepEqual(remindersFor(ON, view('2026-11-15'), '2026-11-15', '09:00', false), []);
  assert.deepEqual(remindersFor(ON, view('2026-11-20'), '2026-11-20', '08:00', false), []);
});
test('no estimate, no period reminder', () => {
  assert.deepEqual(remindersFor(ON, view('2026-11-02', false), '2026-11-02', '08:00', false), []);
  assert.deepEqual(remindersFor(ON, buildCycleView(PERIODS.slice(-2), '2026-11-02', null), '2026-11-02', '08:00', false), []);
  assert.deepEqual(remindersFor(ON, null, '2026-11-02', '08:00', false), []);
});
test('the daily reminder skips a day already logged or a time already past, and stops by itself', () => {
  assert.equal(remindersFor(DAILY, null, '2026-11-02', '08:00', false).length, DAYS_AHEAD);
  assert.equal(remindersFor(DAILY, null, '2026-11-02', '08:00', true)[0].date, '2026-11-03');
  assert.equal(remindersFor(DAILY, null, '2026-11-02', '20:00', false)[0].date, '2026-11-03');
  const ids = remindersFor({ period: true, daily: '20:00' }, view('2026-11-02'), '2026-11-02', '08:00', false).map((r) => r.id);
  assert.equal(new Set(ids).size, DAYS_AHEAD + 1);
});
const OFF = { period: false, daily: null }, NOW = { date: '2026-11-02', time: '08:00' };
const pill = setPill(noPill(), '21:00', '', NOW);
const tests = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, date: `2026-11-${String(28 - i).padStart(2, '0')}`, note: 'check if late', done: i === 11 }));
const plan = (p = pill, time = NOW.time) => remindersFor(OFF, null, NOW.date, time, false, { pill: p, tests: [] });
test('a pill is reminded of each day at its time, except one already marked and days on a break', () => {
  assert.equal(plan().length, PILL_DAYS_AHEAD);
  assert.deepEqual([plan()[0].date, plan()[0].time], ['2026-11-02', '21:00']);
  assert.equal(plan(markPill(pill, NOW.date, 'taken'))[0].date, '2026-11-03');
  assert.equal(plan(pill, '21:00')[0].date, '2026-11-03');
  assert.equal(plan(breakPill(pill, '2026-11-09', NOW))[0].date, '2026-11-09');
  assert.deepEqual(plan(noPill()), []);
});
test('a pregnancy test is reminded of on its morning, soonest first, and not once done', () => {
  const r = remindersFor(OFF, null, NOW.date, NOW.time, false, { pill: noPill(), tests });
  assert.deepEqual([r.length, r[0].date, r[0].time], [10, '2026-11-18', '09:00']);
});
test('everything together fits in what an iPhone holds, with no number used twice', () => {
  const all = remindersFor({ period: true, daily: '20:00' }, view('2026-11-02'), '2026-11-02', '08:00', false, { pill, tests });
  assert.ok(all.length <= 64, `${all.length}`);
  assert.equal(new Set(all.map((r) => r.id)).size, all.length);
});
test('someone\'s own words for the pill are used as they wrote them', () => {
  assert.equal(plan(setPill(pill, '21:00', 'Vitamins!', NOW))[0].body, 'Vitamins!');
});
test('a reminder on a locked phone gives nothing away', () => {
  for (const r of remindersFor({ period: true, daily: '20:00' }, view('2026-11-02'), '2026-11-02', '08:00', false, { pill, tests })) {
    assert.doesNotMatch(`${r.title} ${r.body}`, /period|cycle|regla|mens|flow|bleed|cramp|fertil|ovulat|pregnan|pill|health|symptom|test|late|log\b/i);
  }
});
