import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answerQuestion } from './assistant';
import { buildCycleView } from './cycleView';
import { detailIn, sayDetail, topicOf, type Said } from './details';
import { QUESTIONS } from './filipino';
import { ARTICLES } from './library/articles';
import type { Period } from './types';

const TODAY = '2026-12-27';
const ask = (q: string) => answerQuestion(q, { today: TODAY });
const p = (start_date: string, end_date: string) => ({ start_date, end_date, kind: 'period', end_state: 'ended', flow_level: null }) as Period;

/** What was understood, written short: "late 2 week". */
function short(s: Said | null): string {
  if (!s) return 'none';
  switch (s.what) {
    case 'late': return `${s.gap ? 'gap' : 'late'} ${s.count} ${s.unit}`;
    case 'early': return `early ${s.count} ${s.unit}`;
    case 'last_start': return `start ${s.date}`;
    case 'bleeding': case 'cramps': case 'cycle': case 'unprotected': return `${s.what} ${s.days}`;
    case 'no_first_period': case 'uneven': return `${s.what} ${s.age}`;
    default: return s.what;
  }
}
const reads = (cases: readonly (readonly [string, string])[]) => assert.deepEqual(cases.map(([q]) => `${q} = ${short(detailIn(q, TODAY))}`), cases.map(([q, want]) => `${q} = ${want}`));

test('a stated delay is read in English, Filipino and Taglish', () => reads([
  ['delayed ako ng 2 weeks', 'late 2 week'], ["i'm 2 weeks late", 'late 2 week'], ['2wks delayed na po ako', 'late 2 week'], ['late na ko ng 5 araw kinakabahan ako', 'late 5 day'],
  ['isang buwan na akong delay', 'late 1 month'], ['ilang araw na akong delayed, 9 days na', 'late 9 day'], ['two months late and i took 3 tests all negative', 'late 2 month'],
  ["i haven't had a period in 4 months", 'gap 4 month'], ['dalawang buwan na akong hindi nireregla', 'gap 2 month'], ['3 months na akong walang regla', 'gap 3 month'],
  ["it's been 6 weeks since my last period", 'gap 6 week'], ['di pa rin ako nagkakaroon 40 days na', 'gap 40 day'],
]));
test('so are dates, bleeding, cycle length and early periods', () => reads([
  ['last regla ko nov 10 kelan next', 'start 2026-11-10'], ['last mens ko 11/20', 'start 2026-11-20'], ['LMP nov 28', 'start 2026-11-28'], ['my period started 2 days ago', 'start 2026-12-25'], ['last period ko dec 30', 'start 2025-12-30'],
  ['sampung araw na akong dinudugo', 'bleeding 10'], ['my period lasts 3 days is that normal', 'bleeding 3'], ['2 weeks na may dugo pa rin ako', 'bleeding 14'], ['di tumitigil regla ko 10 days na', 'bleeding 10'],
  ['my cycle is 45 days is that normal', 'cycle 45'], ['cycle ko 24 days lang', 'cycle 24'], ['every 20 days ako nireregla', 'cycle 20'],
  ['napaaga regla ko ng isang linggo', 'early 1 week'], ['my period came 2 weeks early', 'early 2 week'],
]));
test('so are unprotected sex, pregnancy tests, pads and age', () => reads([
  ['nakipag sex ako kagabi walang condom', 'unprotected 1'], ['the condom broke last night', 'unprotected 1'], ['nag sex kami 2 weeks ago walang proteksyon', 'unprotected 14'], ['nag do kami nung isang araw walang condom', 'unprotected 2'],
  ['tampon in for 12 hours', 'tampon'], ['i have had cramps for 2 weeks', 'cramps 14'], ['my last two periods were 3 weeks apart', 'cycle 21'],
  ['positive yung pt ko', 'positive_test'], ['malabong linya sa pt', 'positive_test'], ['i change my pad every hour', 'hourly_pads'],
  ['16 na ako wala pa akong regla', 'no_first_period 16'], ['12 yo no period yet', 'no_first_period 12'], ["i'm 13 and my period is irregular", 'uneven 13'], ['48 na ako irregular na regla ko', 'uneven 48'],
]));
test('a number about something else is left alone', () => reads([
  '2 weeks late sa assignment ko', 'my report is 2 weeks late', 'my boyfriend is 2 weeks late', 'how late can a period be', 'galing ako travel 2 weeks tapos delayed', 'masakit puson ko 3 days na', 'can i use a tampon for 8 hours',  'can stress delay my period by 2 weeks', 'is it normal to have cramps 5 days before period', 'cycle day 14 na ba ako', 'is 28 to 35 days cycle normal', 'exam ko in 2 weeks at may regla ako', 'did i log cramps 3 days ago', 'i have had headaches for 3 days',
  'covid positive ako', 'what if my pregnancy test is positive', 'kung positive ang pt ano gagawin', 'how often should i change my pad', "i'm breastfeeding and no period for 6 months", '6 weeks no mens nagpapasuso ako',
  'i had sex last night no condom but i took plan b', 'nag sex kami kahapon walang condom pero may implant ako', 'last period ko feb 30',
].map((q) => [q, 'none'] as const)));

const EVERY: readonly string[] = ['hindi ko matanggal yung tampon 10 hours na', 'masakit puson ko 1 week na', 'delayed ako ng 2 weeks', 'i am 3 days late', '4 months na akong walang regla', 'no period for 3 weeks', '2 months delayed pero negative PT', "a week late but i'm a virgin", 'i am 16 and 3 weeks late', 'im 52 no period for 13 months',
  'nagpipills ako pero delayed', '5 weeks late and i take pills', 'last period ko oct 5', 'last period ko dec 10', 'last period ko sept 1', 'bleeding for 10 days', '10 days na akong dinudugo', 'my period lasts 5 days', 'my cycle is 28 days', 'my cycle is 40 days',
  'my cycle is 15 days', 'im 14 and my cycle is 45 days', 'my period came 2 weeks early', 'i change my pad every hour', 'i had unprotected sex yesterday', 'i had unprotected sex 5 days ago', 'i had unprotected sex 2 weeks ago', 'i had unprotected sex 3 days ago and my period is late',
  'positive yung pt ko', '12 yo no period yet', '16 yo no period yet', 'im 13 and my period is irregular', 'im 47 and my period is irregular'];
const numbers = (s: string) => (s.match(/\d+/g) ?? []).sort().join(' ');

test('each reply repeats the detail and says the same numbers in both languages', () => {
  const view = buildCycleView([p('2026-09-02', '2026-09-07'), p('2026-10-01', '2026-10-05'), p('2026-10-30', '2026-11-03'), p('2026-11-28', '2026-12-02')], TODAY, null, {});
  for (const q of EVERY) {
    const s = detailIn(q, TODAY);
    assert.ok(s, q);
    assert.ok(ARTICLES.some((a) => a.id === topicOf(s)), q);
    for (const v of [null, view]) {
      const en = sayDetail(s, v, TODAY, 'en'), fil = sayDetail(s, v, TODAY, 'fil');
      assert.equal(numbers(fil), numbers(en), `${q}\n${en}\n${fil}`);
      for (const text of [en, fil]) {
        assert.doesNotMatch(text, /\b(undefined|NaN|null|mg|safe days?)\b|—| {2}/, q);
        if ('count' in s && s.count) assert.ok(text.includes(String(s.count)), `${q}: ${text}`);
      }
    }
  }
});
test('the reply from the live app now uses the two weeks', () => {
  const a = ask('delayed ako ng 2 weeks.');
  assert.match(a.text, /2 linggo nang late/);
  assert.match(a.text, /pregnancy test/);
  assert.equal(a.showMedicalNote, true);
  assert.ok(a.next.every((q) => Object.values(QUESTIONS).includes(q)));
});
test('records are used when they can say more, and a mismatch is pointed out', () => {
  const view = buildCycleView([p('2026-08-05', '2026-08-09'), p('2026-09-02', '2026-09-07'), p('2026-10-01', '2026-10-05'), p('2026-10-30', '2026-11-03'), p('2026-11-28', '2026-12-02')], TODAY, null, {});
  assert.match(answerQuestion('i am 2 weeks late', { today: TODAY, view }).text, /a date may be missing or wrong in Profile/);
  assert.equal(answerQuestion('my last period was nov 28 when is my next one', { today: TODAY, view }).about.kind, 'personal');
});
test('danger still comes first', () => {
  for (const q of ["i'm pregnant and bleeding for 2 days", 'napupuno ko yung napkin sa isang oras', 'puno agad ang napkin kada oras', 'i had sex last night, he forced me, no condom', '10 days na akong dinudugo at nahimatay ako']) assert.equal(ask(q).about.kind, 'safety', q);
});
test('an hour of something else is not an emergency', () => {
  for (const q of ['isang oras na akong basang basa sa ulan', 'puno yung bus kada oras']) assert.notEqual(ask(q).about.kind, 'safety', q);
});
test('a word in common is not enough for a topic about one situation', () => {
  assert.notEqual(ask('i bled for 1 day only').sources[0], ask('i bleed after sex').sources[0]);
  const id = (q: string) => { const { about } = ask(q); return about.kind === 'topic' ? about.id : about.kind; };
  assert.equal(id('nilalagnat ako 2 days na'), 'fever');
  assert.equal(id('i weigh 38 kg and lost my period'), 'weight-cycles');
  assert.equal(id("i'm on day 3 and it's still heavy"), 'heavy-bleeding');
  assert.equal(id('1 year na kami nag try magka baby'), 'trying-to-conceive');
  assert.equal(id('regla ko 2 araw lang'), 'light-periods');
  assert.equal(id('hindi ako niregla last month'), 'missed-period');
  assert.equal(id('2 days before my period i feel sad'), 'pms');
  assert.equal(id('kung positive ang pt ano gagawin'), 'missed-period-test');
});
test('no pattern uses a lookbehind, which stops the whole app on iOS before 16.4', () => {
  const files = readdirSync('lib').filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'));
  assert.ok(files.includes('details.ts'));
  for (const f of files) assert.doesNotMatch(readFileSync(`lib/${f}`, 'utf8'), /\(\?<[!=]/, f);
});
