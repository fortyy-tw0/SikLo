import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerQuestion, SUGGESTIONS, type AnswerContext } from './assistant';
import { buildCycleView } from './cycleView';
import { FIXED_FIL, languageOf, patternInFilipino, QUESTIONS } from './filipino';
import { ARTICLES } from './library/articles';
import { FILIPINO } from './library/filipino';
import { buildMemory } from './memory';
import { FIXED_REPLIES } from './safety';
import { emptyEntry, type DayEntry } from './tracking';
import type { Period } from './types';

const p = (start_date: string, end_date: string | null): Period => ({ start_date, end_date, kind: 'period', end_state: 'ended', flow_level: null });
const e = (o: Partial<DayEntry>): DayEntry => ({ ...emptyEntry(), ...o });
const PERIODS = [p('2026-08-05', '2026-08-09'), p('2026-09-02', '2026-09-07'), p('2026-10-01', '2026-10-05'), p('2026-10-30', '2026-11-03'), p('2026-11-28', '2026-12-02')];
const ENTRIES = { '2026-10-30': e({ flow: 'heavy', symptoms: ['Cramps'], pain: 'severe' }), '2026-10-31': e({ flow: 'heavy', pain: 'severe' }), '2026-11-26': e({ symptoms: ['Bloating'], moods: ['Low'] }),
  '2026-11-27': e({ moods: ['Low'] }), '2026-11-28': e({ symptoms: ['Cramps', 'Headache'], note: 'umuwi nang maaga' }), '2026-11-29': e({ symptoms: ['Cramps'], moods: ['Low'] }) };
function database(today: string, periods = PERIODS, entries: Record<string, DayEntry> = ENTRIES, estimate = true): AnswerContext {
  const view = buildCycleView(periods, today, null, { estimate });
  return { view, memory: buildMemory({ periods, entries, intimacy: {}, view, today }), periods, entries, today };
}
const STATES: Record<string, AnswerContext> = {
  'mid-cycle': database('2026-12-12'), 'any day': database('2026-12-26'), 'inside the range': database('2026-12-29'), late: database('2027-01-08'), 'on a period': database('2026-11-30'),
  'two cycles': database('2026-12-12', PERIODS.slice(3)), 'no logs': database('2026-12-12', PERIODS, {}), 'estimates off': database('2026-12-12', PERIODS, ENTRIES, false),
  irregular: database('2026-12-12', [p('2026-07-09', '2026-07-13'), p('2026-08-02', '2026-08-12'), p('2026-09-14', null), p('2026-10-12', '2026-10-17'), p('2026-12-02', '2026-12-06')]),
  empty: database('2026-12-12', [], {}),
};
const ask = (q: string, ctx = STATES['mid-cycle']) => answerQuestion(q, ctx);
/** Each question gets the kind of answer named beside it, in Filipino. */
const reaches = (kinds: Record<string, string>) => assert.deepEqual(Object.entries(kinds).flatMap(([q, want]) => {
  const { about, lang } = ask(q);
  const got = 'what' in about && about.kind !== 'off_topic' ? about.what : about.kind;
  return got === want && lang === 'fil' ? [] : [`"${q}" got ${got} in ${lang}, not ${want}`];
}), []);
const numbers = (s: string) => [...s.replace(/7 days|7 araw/g, '').matchAll(/\d+/g)].map((m) => Number(m[0])).sort((a, b) => a - b);

test('the language is told apart, and Taglish counts as Filipino', () => {
  for (const q of ['Bakit masakit ang puson ko?', 'normal ba na late ang period ko', 'delayed ako', 'nahihilo ako pag may regla', 'why ang sakit ng puson ko', 'masakit puson', 'salamat', 'pwede ba mag gym habang may mens', 'buntis ba ako'])
    assert.equal(languageOf(q), 'fil', q);
  for (const q of ['Why do I get cramps?', 'is my regla late', 'may I swim on my period', 'what is mens', 'can i take a pa test', 'I may be pregnant', 'hello there, how are you', 'When should I see a doctor?'])
    assert.equal(languageOf(q), 'en', q);
  for (const q of ['PCOS?', 'cramps', 'ok']) assert.equal(languageOf(q), null, q);
});

test('a short follow-up stays in the language of the conversation', () => {
  const first = ask('Bakit sumasakit ang puson ko?');
  assert.equal(first.lang, 'fil');
  assert.equal(answerQuestion('PCOS?', { ...STATES['mid-cycle'], thread: first.thread }).lang, 'fil');
  assert.equal(answerQuestion('What is PCOS?', { ...STATES['mid-cycle'], thread: first.thread }).lang, 'en');
  assert.equal(ask('PCOS?').lang, 'en');
});

test('every topic is in Filipino', () => {
  assert.deepEqual(Object.keys(FILIPINO).sort(), ARTICLES.map((a) => a.id).sort());
});

test('every suggestion has a Filipino wording that gives the same answer', () => {
  const offered = new Set<string>(SUGGESTIONS);
  for (const ctx of Object.values(STATES)) for (const q of Object.keys(QUESTIONS)) ask(q, ctx).next.forEach((n) => offered.add(n));
  for (const q of offered) assert.ok(QUESTIONS[q], `no Filipino for "${q}"`);
  for (const [en, fil] of Object.entries(QUESTIONS)) {
    const a = ask(fil);
    assert.equal(a.lang, 'fil', fil);
    assert.equal(a.english, ask(en).text, fil);
  }
});

test('an answer from the records has the same numbers in both languages, whatever the state of the records', () => {
  for (const [state, ctx] of Object.entries(STATES)) for (const [en, fil] of Object.entries(QUESTIONS)) {
    const a = ask(en, ctx), b = ask(fil, ctx);
    assert.ok(b.text.length > 10 && !/undefined|NaN|null/.test(b.text), `${state}: ${fil}: ${b.text}`);
    assert.deepEqual([b.kind, b.crisis, b.basis], [a.kind, a.crisis, a.basis]);
    if (a.kind === 'cycle') assert.deepEqual(new Set(numbers(b.text)), new Set(numbers(a.text)), `${state}: ${en}\n${a.text}\n${b.text}`);
  }
});

test('urgent replies keep every phone number, and send her to the same help', () => {
  for (const [flag, text] of Object.entries(FIXED_FIL)) assert.deepEqual(numbers(text), numbers(FIXED_REPLIES[flag as keyof typeof FIXED_REPLIES]), flag);
  for (const q of ['gusto ko nang mamatay', 'ginahasa ako', 'nahimatay ako kanina', 'hindi ako makahinga', 'buntis ako at dinudugo']) {
    const a = ask(q);
    assert.ok(a.crisis && a.lang === 'fil' && a.next.length === 0 && a.personal.length === 0, q);
    assert.match(a.text, /911/, q);
  }
  assert.match(ask('gusto ko nang mamatay').text, /1553/);
  assert.match(ask('buntis ba ako').text, /pregnancy test/);
  assert.match(ask('ano gamot sa sakit ng puson').text, /pharmacist/);
});

test('typed Filipino reaches her own records', () => {
  const kinds: Record<string, string> = {
    'kailan ako rereglahin': 'next_period', 'kelan ang next period ko': 'next_period', 'ilang araw na lang bago ang regla ko': 'next_period',
    'late na ba ako': 'late', 'delayed ba ako': 'late', 'bakit hindi pa ako dinadatnan': 'why_late', 'bakit delayed ang regla ko': 'why_late',
    'kelan kaya ako magkakaroon': 'next_period', 'magkakaroon na ba ako next week': 'next_period', 'kumusta cycle ko': 'patterns', 'gaano kadalas sumakit ulo ko': 'symptom_history',
    'kailan ang huling regla ko': 'last_period', 'kailan ako huling niregla': 'last_period', 'anong phase na ako': 'phase', 'pang ilang araw na ako ng cycle ko': 'cycle_day',
    'gaano kahaba ang cycle ko': 'cycle_length', 'gaano katagal ang regla ko': 'period_length', 'regular ba ang regla ko': 'regular',
    'ano ang napansin mo sa logs ko': 'patterns', 'ikumpara mo ang huling dalawang cycle ko': 'compare', 'kailan ako fertile': 'fertile',
    'ano ang mga naramdaman ko noong nakaraang buwan': 'range', 'ano ang sintomas ko noong nobyembre': 'range', 'gaano kadalas ako magka headache': 'symptom_history',
  };
  reaches(kinds);
  const say = (q: string, re: RegExp, ctx?: AnswerContext) => assert.match(ask(q, ctx).text, re, q);
  say('kailan ako rereglahin', /bandang December 27, mga 15 araw mula ngayon.*December 24 at December 30/);
  say('late na ba ako', /Hindi ka late/);
  say('late na ba ako', /Hindi pa late.*December 27, 2 araw na ang nakalipas/, STATES['inside the range']);
  say('late na ba ako', /9 araw na itong lampas.*test lang ang makakapagsabi/, STATES.late);
  say('ano ang mga naramdaman ko noong nakaraang buwan', /noong November 2026.*nag-log.*cramps \(November 28 at 29\)/is);
  say('regular ba ang cycle ko', /irregular/, STATES.irregular);
});

test('typed Filipino reaches app help and small talk', () => {
  const kinds: Record<string, string> = {
    'sino ang nakakakita ng data ko': 'privacy', 'ligtas ba ang data ko dito': 'privacy', 'nakikita ba ng iba yung nilalagay ko dito': 'privacy', 'paano burahin ang data ko': 'delete', 'paano ko ilalagay ang regla ko': 'change_record',
    'paano mag log ng regla': 'change_record', 'gumagana ba to kahit walang internet': 'offline', 'tama ba ang hula ng app': 'accuracy', 'ano ang kaya mong gawin': 'features',
    'salamat po': 'thanks', 'kumusta ka na': 'how_are_you', 'magandang gabi': 'greeting', 'sino ka': 'who_are_you',
  };
  reaches(kinds);
  const cramps = ask('bakit masakit ang puson ko');
  const next = (q: string) => answerQuestion(q, { ...STATES['mid-cycle'], thread: cramps.thread });
  assert.equal(next('anong gagawin ko').thread.article, 'pain-relief');
  assert.match(next('normal lang ba yan').text, /Magandang magpatingin/);
  assert.notEqual(next('ano pa').thread.article, 'cramps');
});

test('sharing is explained in English only, and the talk goes on in Filipino', () => {
  const a = ask('paano ko i-share ang calendar ko sa jowa ko');
  assert.match(a.text, /^You can share your calendar/);
  assert.equal(a.english, undefined);
  assert.equal(a.thread.lang, 'fil');
});

test('a topic asked about in Filipino is answered in Filipino, with what she logged', () => {
  const a = ask('Bakit sumasakit ang puson ko?');
  assert.equal(a.text, FILIPINO.cramps.text);
  assert.deepEqual(a.sources, ['Sakit ng puson']);
  assert.match(a.personal.join(' '), /Na-log mo ang cramps nang 3 araw, sa 2 cycle/);
  assert.match(ask('may dugo pagkatapos makipagtalik').text, /dapat ipatingin sa doktor/);
  assert.equal(a.other, undefined);
  for (const [q, id] of [['bakit ang tagal ng regla ko ngayon', 'heavy-bleeding'], ['okay lang ba uminom ng kape', 'caffeine-alcohol'], ['tinatamad ako lagi pag may regla', 'fatigue']])
    assert.equal(ask(q).thread.article, id, q);
});

test('every kind of pattern can be said in Filipino', () => {
  const { memory, view } = STATES['mid-cycle'];
  const kinds = memory!.patterns.filter((x) => x.key !== 'logging');
  assert.ok(kinds.length >= 6);
  for (const x of kinds) assert.ok(patternInFilipino(x, view), x.key);
});
