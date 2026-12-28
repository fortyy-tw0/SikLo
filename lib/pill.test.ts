import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakPill, markPill, noPill, pillHistory, pillNow, pillOn, pillStatus, readPill, readTests, setPill, stopPill, testsDue, type Now } from './pill';

const at = (date: string, time: string): Now => ({ date, time });
const MON = '2026-11-02', TUE = '2026-11-03', WED = '2026-11-04';
const ON = setPill(noPill(), '21:00', '', at(MON, '08:00'));

test('a pill is ahead, then due for two hours, then missed', () => {
  assert.equal(pillStatus(ON, MON, at(MON, '20:59')), 'later');
  assert.equal(pillStatus(ON, MON, at(MON, '21:00')), 'due');
  assert.equal(pillStatus(ON, MON, at(MON, '23:00')), 'due');
  assert.equal(pillStatus(ON, MON, at(MON, '23:01')), 'missed');
  assert.equal(pillStatus(ON, '2026-11-01', at(MON, '23:01')), null);
});
test('taken and skipped are kept, and a missed pill can still be marked', () => {
  assert.equal(pillStatus(markPill(ON, MON, 'taken'), MON, at(TUE, '08:00')), 'taken');
  assert.equal(pillStatus(markPill(ON, MON, 'skipped'), MON, at(TUE, '08:00')), 'skipped');
  assert.equal(pillStatus(markPill(markPill(ON, MON, 'taken'), MON, null), MON, at(TUE, '08:00')), 'missed');
});
test('a late-night pill is still asked about after midnight', () => {
  const late = setPill(noPill(), '23:30', '', at(MON, '08:00'));
  assert.deepEqual([pillNow(late, at(TUE, '01:30'))?.date, pillNow(late, at(TUE, '01:30'))?.status], [MON, 'due']);
  assert.deepEqual([pillNow(late, at(TUE, '01:31'))?.date, pillNow(late, at(TUE, '01:31'))?.status], [TUE, 'later']);
  assert.equal(pillNow(markPill(late, MON, 'taken'), at(TUE, '00:30'))?.date, TUE);
});
test('turning it on never makes a missed pill', () => {
  const evening = setPill(noPill(), '08:00', '', at(MON, '20:00'));
  assert.equal(pillStatus(evening, MON, at(MON, '20:00')), null);
  assert.equal(pillOn(evening)?.from, TUE);
  assert.equal(pillStatus(setPill(noPill(), '08:00', '', at(MON, '09:30')), MON, at(MON, '09:30')), 'due');
});
test('changing the time keeps what already happened', () => {
  const taken = setPill(markPill(ON, MON, 'taken'), '07:00', '', at(MON, '22:00'));
  assert.equal(pillStatus(taken, MON, at(TUE, '06:00')), 'taken');
  assert.deepEqual([pillStatus(taken, TUE, at(TUE, '06:00')), pillStatus(taken, TUE, at(TUE, '09:01'))], ['later', 'missed']);
  const missed = setPill(ON, '07:00', '', at(TUE, '12:00'));   // Monday missed, Tuesday open: its old time stands
  assert.deepEqual([pillStatus(missed, MON, at(TUE, '12:00')), pillStatus(missed, TUE, at(TUE, '12:00')), pillOn(missed)?.from], ['missed', 'later', WED]);
  const later = setPill(ON, '22:00', '', at(MON, '12:00'));
  assert.deepEqual(later.spans, [{ from: MON, until: null, time: '22:00' }]);
  assert.deepEqual(setPill(ON, '21:00', ' Hello ', at(TUE, '12:00')), { ...ON, words: 'Hello' });
});
test('turning it off stops the count and keeps the past', () => {
  const off = stopPill(ON, at(WED, '12:00'));
  assert.equal(pillOn(off), null);
  assert.equal(pillStatus(off, WED, at('2026-11-10', '12:00')), null);
  assert.deepEqual(pillHistory(off, at('2026-11-10', '12:00')).map((d) => [d.date, d.status]), [[TUE, 'missed'], [MON, 'missed']]);
  assert.deepEqual(stopPill(ON, at(MON, '12:00')).spans, []);
});
test('days on a break are not missed, and it starts again by itself', () => {
  const rest = breakPill(ON, '2026-11-10', at(TUE, '12:00'));
  const now = at('2026-11-10', '23:30');
  assert.deepEqual(pillHistory(rest, now).map((d) => d.date), ['2026-11-10', MON]);
  assert.equal(pillNow(rest, at('2026-11-06', '12:00')), null);
  assert.equal(pillOn(setPill(rest, '20:00', '', at('2026-11-06', '12:00')))?.from, '2026-11-10');
  assert.equal(breakPill(ON, TUE, at(TUE, '12:00')), ON);
});
test('a pregnancy test waits until it is done, and is never missed', () => {
  const tests = readTests([{ id: 'b', date: TUE, note: '', done: false }, { id: 'a', date: '2026-10-01', note: 'x' }, { id: 'c', date: MON, note: '', done: true }]);
  assert.deepEqual(testsDue(tests, MON).map((t) => t.id), ['a']);
  assert.deepEqual(testsDue(tests, TUE).map((t) => t.id), ['a', 'b']);
});
test('damaged or foreign data is dropped, not shown', () => {
  assert.deepEqual(readPill('x'), noPill());
  assert.deepEqual(readPill({ spans: [{ from: 'no', until: null, time: '21:00' }, { from: MON, until: null, time: '25:00' }, { from: MON, until: null, time: '21:00', extra: 1 }, { from: TUE, until: null, time: '22:00' }, { from: TUE, until: MON, time: '22:00' }], days: { [MON]: 'taken', [TUE]: 'eaten', bad: 'taken' }, words: 5 }),
    { spans: [{ from: MON, until: null, time: '21:00' }], days: { [MON]: 'taken' }, words: '' });
  assert.deepEqual(readTests([{ id: 1, date: MON }, null, { id: 'a', date: '2026-02-31' }]), []);
  assert.deepEqual(readPill(JSON.parse(JSON.stringify(ON))), ON);
});
