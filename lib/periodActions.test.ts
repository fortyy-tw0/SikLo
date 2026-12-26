import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endPeriod, openPeriod, startPeriod, startProblem, todayAction } from './periodActions';
import type { Period } from './types';

const p = (start_date: string, end_date: string | null = null): Period => ({ start_date, end_date, kind: 'period', end_state: end_date ? 'ended' : 'ongoing', flow_level: null });

test('Today offers a start, then an end, then nothing until the next one could begin', () => {
  let list = [p('2026-11-20', '2026-11-24')];
  assert.equal(todayAction(list, '2026-12-18'), 'start');
  list = startPeriod(list, '2026-12-18');
  assert.equal(todayAction(list, '2026-12-18'), 'end');
  list = endPeriod(list, openPeriod(list, '2026-12-22')!, '2026-12-22');
  assert.equal(list[1].end_date, '2026-12-22');
  assert.equal(todayAction(list, '2026-12-23'), null);
  assert.equal(todayAction(list, '2027-01-14'), 'start');
});

test('a period nobody ended is not assumed to be going weeks later', () => {
  const list = [p('2026-11-20')];
  assert.equal(openPeriod(list, '2026-11-25')?.start_date, '2026-11-20');
  assert.equal(openPeriod(list, '2026-12-18'), null);
  assert.equal(todayAction(list, '2026-12-18'), 'start');
});

test('future, repeated and overlapping starts are refused with a reason', () => {
  const list = [p('2026-12-10', '2026-12-14')];
  assert.equal(startProblem(list, '2026-12-27', '2026-12-26'), 'future');
  assert.equal(startProblem(list, '2026-12-12', '2026-12-26'), 'inside');
  assert.equal(startProblem(list, '2026-12-08', '2026-12-26'), 'too_close');
  assert.equal(startProblem(list, '2026-12-26', '2026-12-26'), null);
});

test('recording a start changes nothing that was already there', () => {
  const list = [p('2026-11-20', '2026-11-24')];
  const next = startPeriod(list, '2026-12-18');
  assert.deepEqual(next[0], list[0]);
  assert.equal(list.length, 1);
});
