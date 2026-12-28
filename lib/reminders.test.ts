import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCycleView } from './cycleView';
import { DAYS_AHEAD, readReminders, remindersFor } from './reminders';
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
test('a reminder on a locked phone gives nothing away', () => {
  for (const r of remindersFor({ period: true, daily: '20:00' }, view('2026-11-02'), '2026-11-02', '08:00', false)) {
    assert.doesNotMatch(`${r.title} ${r.body}`, /period|cycle|regla|mens|flow|bleed|cramp|fertil|ovulat|pregnan|pill|health|symptom|log\b/i);
  }
});
