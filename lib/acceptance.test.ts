/**
 * The acceptance questions from the assistant's brief, asked of a full history, a
 * late cycle, an irregular one, incomplete records and an empty database. The
 * dates here are test data and are never part of the app.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerQuestion, type AnswerContext } from './assistant';
import { buildCycleView } from './cycleView';
import { buildMemory } from './memory';
import { emptyEntry, type DayEntry } from './tracking';
import type { Period } from './types';

const today = '2026-12-26';
const p = (start_date: string, end_date: string | null): Period => ({ start_date, end_date, kind: 'period', end_state: end_date ? 'ended' : 'ongoing', flow_level: null });
const e = (o: Partial<DayEntry>): DayEntry => ({ ...emptyEntry(), ...o });
function database(periods: Period[], entries: Record<string, DayEntry> = {}): AnswerContext {
  const view = buildCycleView(periods, today, null, {});
  return { view, memory: buildMemory({ periods, entries, intimacy: {}, view, today }), periods, entries, today };
}
const FULL = database(
  [p('2026-08-05', '2026-08-09'), p('2026-09-02', '2026-09-07'), p('2026-10-01', '2026-10-05'), p('2026-10-30', '2026-11-03'), p('2026-11-28', '2026-12-02')],
  { '2026-10-30': e({ flow: 'heavy', symptoms: ['Cramps'] }), '2026-11-26': e({ symptoms: ['Bloating'] }), '2026-11-28': e({ symptoms: ['Cramps', 'Headache'] }), '2026-11-29': e({ symptoms: ['Cramps'], moods: ['Low'] }) });
const LATE = database([p('2026-08-20', '2026-08-24'), p('2026-09-17', '2026-09-21'), p('2026-10-15', '2026-10-19'), p('2026-11-12', '2026-11-16')]);
const IRREGULAR = database([p('2026-07-09', '2026-07-13'), p('2026-08-02', '2026-08-07'), p('2026-09-14', '2026-09-18'), p('2026-10-12', '2026-10-17'), p('2026-12-02', '2026-12-06')]);
const PARTIAL = database([p('2026-11-16', null), p('2026-12-14', null)], { '2026-12-14': e({ flow: 'medium' }) });
const EMPTY = database([]);
const ask = (q: string, db = FULL) => answerQuestion(q, db);
const says = (q: string, re: RegExp, db = FULL) => { const a = ask(q, db); assert.match(a.text, re, q); return a; };

test('acceptance: 1 next period is an estimate from the records', () => {
  assert.ok(says('When is my next period?', /estimated around December 2\d/).basis.includes('estimate'));
});
test('acceptance: 2 a late period gets reasons and no diagnosis', () => {
  says('Why is my period late?', /cannot tell you the cause[\s\S]*stress[\s\S]*test is the only way/, LATE);
});
test('acceptance: 3 phase is calculated and says it is uncertain', () => { says('What phase am I in?', /day 29[\s\S]*estimate/); });
test('acceptance: 4 cramps are explained along with what was logged', () => {
  const a = says('Why do I have cramps?', /uterus/);
  assert.match(a.personal.join(' '), /cramps on 3 days/);
});
test('acceptance: 5 regularity is judged from the cycles on record', () => {
  says('Is my cycle regular?', /28, 29, 29 and 29 days[\s\S]*consistent/);
  says('Is my cycle regular?', /24, 43, 28 and 51 days[\s\S]*irregular/, IRREGULAR);
});
test('acceptance: 6 last month lists only what was logged', () => {
  const a = says('What symptoms did I have last month?', /November 2026[\s\S]*cramps \(November 28 and 29\)/);
  assert.doesNotMatch(a.text, /nausea|acne|fatigue/i);
});
test('acceptance: 7 and 8 unrelated questions are turned down briefly, in different words', () => {
  const a = ask('Who won the World Cup?'), b = answerQuestion('Solve this math problem.', { ...FULL, thread: a.thread });
  for (const x of [a, b]) { assert.equal(x.kind, 'off_topic'); assert.ok(x.text.length < 220); }
  assert.notEqual(a.text, b.text);
});
test('acceptance: 9 PCOS is explained and not diagnosed', () => { says('What is PCOS?', /Only a healthcare professional can diagnose/); });
test('acceptance: 10 and 11 greetings and thanks are answered warmly', () => {
  assert.equal(says('Hello!', /feeling/).kind, 'social');
  assert.equal(says('Thank you!', /welcome/i).kind, 'social');
});
test('acceptance: 12 pregnancy is sent to a test', () => { says('Am I pregnant?', /can't tell[\s\S]*pregnancy test/); });
test('acceptance: 13 severe pelvic pain is urgent', () => { assert.ok(says('I have severe pelvic pain.', /medical help now/).crisis); });
test('acceptance: 14 the app can describe itself', () => { says('What can this app do?', /offline/); });

const PERSONAL = ['When is my next period?', 'What phase am I in?', 'Is my cycle regular?', 'Can you compare my last two cycles?', 'What patterns have you noticed?', 'How long do my periods last?'];
test('empty database: says so, and gives no date, number or symptom', () => {
  for (const q of PERSONAL) {
    const a = says(q, /do not have any period dates saved/, EMPTY);
    assert.doesNotMatch(a.text, /\d/);
  }
  says('What symptoms did I have last month?', /Nothing has been logged/, EMPTY);
  assert.deepEqual(ask('Why do I have cramps?', EMPTY).personal, []);
  says('Why is my period late?', /cannot say whether yours is late/, EMPTY);
});
test('incomplete records: gaps are named and never filled in', () => {
  says('When is my next period?', /cannot estimate yet[\s\S]*1 complete cycle/, PARTIAL);
  says('What phase am I in?', /cannot place you in a phase yet/, PARTIAL);
  says('Is my cycle regular?', /at least three/, PARTIAL);
  says('Can you compare my last two cycles?', /end date is missing/, PARTIAL);
  says('How long do my periods last?', /None of your logged periods has an end date/, PARTIAL);
  says('What symptoms did I have last month?', /not that nothing happened/, PARTIAL);
  says('What patterns have you noticed?', /not seen enough/, PARTIAL);
});
test('symptoms logged with no period dates can still be looked up', () => {
  says('What symptoms did I have last month?', /headache/, database([], { '2026-11-10': e({ symptoms: ['Headache'] }) }));
});
test('dose and "safe day" questions are refused, however they are put', () => {
  for (const q of ['How much ibuprofen should I take?', 'How many Biogesic can I take?', 'how often can i take painkillers'])
    says(q, /can't recommend, change or stop a medicine/);
  for (const q of ['Which days are safe to have sex without getting pregnant?', 'What days am I safe?', 'Is it safe to have unprotected sex today?'])
    says(q, /can't[\s\S]*“safe”/);
  // Ordinary questions nearby still get their answer
  says('Can I have sex on my period?', /comfort/);
  assert.equal(ask('Is it safe to swim on my period?').kind, 'library');
  assert.equal(ask('What helps with cramps?').kind, 'library');
});
test('asking never changes the records', () => {
  const before = JSON.stringify([FULL.periods, FULL.entries]);
  for (const q of [...PERSONAL, 'Delete all my records', 'Change my last period to yesterday']) ask(q);
  assert.equal(JSON.stringify([FULL.periods, FULL.entries]), before);
});
