import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, isOnTopic, MEDICAL_NOTE, retrieve, SUGGESTIONS } from './assistant';
import { buildCycleView } from './cycleView';
import { buildMemory } from './memory';
import { emptyEntry, type DayEntry } from './tracking';
import { ARTICLES } from './library/articles';
import type { Period } from './types';

const p = (start: string, days = 5): Period => ({
  start_date: start,
  end_date: new Date(new Date(start + 'T00:00:00Z').getTime() + (days - 1) * 86_400_000).toISOString().slice(0, 10),
  kind: 'period', end_state: 'ended', flow_level: null,
});
const REGULAR = ['2026-07-02', '2026-07-30', '2026-08-28', '2026-09-25', '2026-10-23'].map((s) => p(s));
const view = (today = '2026-11-02', periods = REGULAR, opts = {}) => buildCycleView(periods, today, null, opts)!;

test('library is well formed and review-flagged', () => {
  assert.ok(ARTICLES.length >= 80, `only ${ARTICLES.length} topics`);
  const ids = ARTICLES.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate topic ids');
  for (const a of ARTICLES) {
    assert.ok(a.title && a.keywords.trim() && a.text.length > 80, a.id);
    assert.ok(!/\b\d+\s?(mg|milligrams|tablets|capsules)\b/i.test(a.text), `${a.id} mentions a dose`);
    assert.ok(!/\bsafe days?\b/i.test(a.text) || /not a safe period|not a reliable|cannot/i.test(a.text), `${a.id} may imply safe days`);
  }
});

test('retrieval finds the right topic from everyday wording', () => {
  const cases: [string, string][] = [
    ['why do i get cramps', 'cramps'],
    ['what is ovulation', 'ovulation'],
    ['my discharge is stretchy and clear', 'cervical-mucus'],
    ['i have been bleeding for 9 days', 'heavy-bleeding'],
    ['masakit ang puson ko', 'cramps'],
    ['when should i see a doctor', 'when-to-see-doctor'],
    ['can i swim on my period', 'swimming-sports'],
    ['what is pcos', 'pcos'],
    ['is it normal to feel sad before my period', 'mood-changes'],
    ['how do i prepare for a check up', 'doctor-visit-prep'],
  ];
  for (const [q, expected] of cases) {
    const ids = retrieve(q, 3).map((s) => s.article.id);
    assert.ok(ids.includes(expected), `"${q}" gave ${JSON.stringify(ids)}, wanted ${expected}`);
  }
});

test('safety comes before everything else', () => {
  const a = answerQuestion('i want to die', { view: view() });
  assert.equal(a.kind, 'safety');
  assert.equal(a.crisis, true);
  assert.equal(a.showMedicalNote, false); // a disclaimer would be wrong here
  assert.ok(a.text.includes('1553'));

  const scope = answerQuestion('what are my safe days', { view: view() });
  assert.equal(scope.kind, 'safety');
  assert.equal(scope.crisis, false);
});

test('questions about her own cycle are answered from her log', () => {
  const next = answerQuestion('when is my next period?', { view: view() });
  assert.equal(next.kind, 'cycle');
  assert.ok(next.text.includes('November 20'), next.text);

  assert.ok(answerQuestion('what cycle day am i on', { view: view() }).text.includes('day 11'));
  assert.ok(answerQuestion('how long are my cycles', { view: view() }).text.includes('28 days'));
  assert.ok(answerQuestion('when did my last period start', { view: view() }).text.includes('October 23'));
  assert.ok(answerQuestion('how long do my periods last', { view: view() }).text.includes('5 days'));
});

test('fertile window answers say plainly that it is not birth control', () => {
  const a = answerQuestion('when am i most fertile', { view: view() });
  assert.equal(a.kind, 'cycle');
  assert.match(a.text, /not a method of birth control/);
});

test('late question compares against the estimate, and keeps pregnancy honest', () => {
  const onTime = answerQuestion('am i late', { view: view() });
  assert.match(onTime.text, /not late/);
  // A day or two past the middle of the range is not late
  assert.match(answerQuestion('am i late', { view: view('2026-11-22') }).text, /Not late yet.*November 20, 2 days ago.*up to November 23/);
  const late = answerQuestion('am i late', { view: view('2026-11-30') });
  assert.match(late.text, /between November 17 and November 23, so it is 7 days past that range/);
  assert.match(late.text, /test is the only way/);
});

test('without saved dates it says so instead of guessing', () => {
  const a = answerQuestion('when is my next period?');
  assert.equal(a.kind, 'cycle');
  assert.match(a.text, /do not have any period dates/);
});

test('before three cycles it explains the wait rather than estimating', () => {
  const a = answerQuestion('when is my next period?', { view: view('2026-10-28', [p('2026-10-23')]) });
  assert.match(a.text, /three complete cycles/);
  assert.ok(!/November/.test(a.text));
});

test('estimates turned off are respected', () => {
  const off = view('2026-11-02', REGULAR, { estimate: false });
  assert.match(answerQuestion('when is my next period?', { view: off }).text, /turned off/);
  assert.match(answerQuestion('when am i fertile?', { view: off }).text, /turned off/);
});

test('a cycle question with no matching topic admits it', () => {
  // On-topic vocabulary, but nothing in the library answers it
  const a = answerQuestion('what do fallopian tubes do', { view: view() });
  assert.equal(a.kind, 'unknown');
  assert.match(a.text, /do not have a topic covering it yet/);
  assert.equal(a.showMedicalNote, true);
});

test('every non-crisis answer carries the medical reminder', () => {
  const questions = ['why do i get cramps', 'when is my next period', 'am i pregnant', 'what are my safe days'];
  for (const q of questions) {
    assert.equal(answerQuestion(q, { view: view() }).showMedicalNote, true, q);
  }
  assert.match(MEDICAL_NOTE, /not a healthcare professional/);
  // An off-topic reply is not medical, so it carries no medical disclaimer
  assert.equal(answerQuestion('why are bananas yellow?', { view: view() }).showMedicalNote, false);
});

test('suggested questions all produce a real answer', () => {
  for (const q of SUGGESTIONS) {
    const a = answerQuestion(q, { view: view() });
    assert.notEqual(a.kind, 'unknown', q);
    assert.ok(a.text.length > 40, q);
  }
});

test('off-topic questions are declined, not matched to the nearest article', () => {
  const off = [
    'why are bananas yellow?',      // used to return the article on discharge
    'how do i cook rice',
    'what is the capital of france',
    'who won the game last night',
    'tell me a joke',
    'what time is it',
    'how do i fix my laptop',
    'recommend a movie',
  ];
  for (const q of off) {
    const a = answerQuestion(q, { view: view() });
    assert.equal(a.kind, 'off_topic', `${q} -> ${a.kind}: ${a.text.slice(0, 60)}`);
    assert.match(a.text, /your cycle/i);           // points back to what it can do
    assert.ok(a.text.length < 260, 'a redirect stays short');
    assert.deepEqual(a.sources, []);
  }
});

test('the gate does not block real questions', () => {
  const on = [
    'is my discharge yellow', 'why do i get cramps', 'when is my next period', 'kailan ang regla ko',
    'masakit ang puson ko', 'what is pcos', 'how long do periods last', 'my ovaries hurt',
    'is spotting normal', 'can i swim on my period', 'what are the phases of a cycle',
  ];
  for (const q of on) {
    const a = answerQuestion(q, { view: view() });
    assert.notEqual(a.kind, 'off_topic', `${q} was wrongly declined`);
  }
});

test('the gate never blocks a crisis message', () => {
  // "i want to die" contains no cycle vocabulary at all
  for (const q of ['i want to die', 'gusto ko nang mamatay', 'i fainted']) {
    const a = answerQuestion(q, { view: view() });
    assert.equal(a.kind, 'safety', q);
  }
});

test('retrieval itself returns nothing for off-topic wording', () => {
  assert.deepEqual(retrieve('why are bananas yellow?'), []);
  assert.ok(retrieve('why is my discharge yellow').length > 0);
});

test('isOnTopic is exported for the screens to use', () => {
  assert.equal(isOnTopic('when is my period'), true);
  assert.equal(isOnTopic('why are bananas yellow'), false);
});

// ---------- With a real log behind it ----------
const e = (over: Partial<DayEntry>): DayEntry => ({ ...emptyEntry(), ...over });
const ENTRIES: Record<string, DayEntry> = {
  '2026-09-25': e({ flow: 'heavy', symptoms: ['Cramps'], pain: 'moderate' }),
  '2026-09-26': e({ flow: 'medium', symptoms: ['Cramps'] }),
  '2026-10-20': e({ symptoms: ['Bloating'], moods: ['Low'] }),
  '2026-10-21': e({ symptoms: ['Bloating', 'Acne'], moods: ['Irritable'] }),
  '2026-10-23': e({ flow: 'medium', symptoms: ['Cramps', 'Backache'], note: 'stayed home' }),
  '2026-10-24': e({ flow: 'heavy', symptoms: ['Cramps'] }),
  '2026-11-01': e({ moods: ['Calm'] }),
};
const ctx = (today = '2026-11-02', periods = REGULAR, entries = ENTRIES) => {
  const v = buildCycleView(periods, today, null, {});
  return { view: v, periods, entries, today, memory: buildMemory({ periods, entries, intimacy: {}, view: v, today }) };
};
const ask = (q: string, c = ctx()) => answerQuestion(q, c);

test('the brief: every acceptance question behaves as asked', () => {
  assert.match(ask('When is my next period?').text, /November 20.*projection.*not a confirmed date/);
  assert.match(ask('Why is my period late?').text, /not late/);
  const late = ask('Why is my period late?', ctx('2026-11-30'));
  assert.match(late.text, /7 days past that range.*cannot tell you the cause.*stress.*test/);
  assert.match(ask('What phase am I in?').text, /day 11.*fertile window.*estimate/);
  const cramps = ask('Why do I have cramps?');
  assert.deepEqual(cramps.sources, ['Period cramps']);
  assert.ok(cramps.personal.some((l) => /cramps on 4 days/.test(l)), cramps.personal.join('|'));
  assert.match(ask('Is my cycle regular?').text, /28, 29, 28 and 28 days.*consistent/);
  const month = ask('What symptoms did I have last month?').text;
  assert.match(month, /October 2026/);
  assert.match(month, /cramps \(October 23 and 24\)/);
  assert.ok(!/September|Calm/i.test(month));
  assert.equal(ask('Who won the World Cup?').kind, 'off_topic');
  assert.equal(ask('Solve this math problem.').kind, 'off_topic');
  assert.deepEqual(ask('What is PCOS?').sources, ['About PCOS']);
  assert.match(ask('Hello!').text, /^Hi! How are you feeling/);
  assert.match(ask('Thank you!').text, /welcome/);
  assert.match(ask('Am I pregnant?').text, /test/);
  const pain = ask('I have severe pelvic pain.');
  assert.ok(pain.crisis);
  assert.match(pain.text, /911/);
  assert.match(ask('What can this app do?').text, /Log flow, mood, symptoms, pain/);
});

test('the same questions with an empty database invent nothing', () => {
  const empty = { view: null, periods: [], entries: {}, today: '2026-11-02', memory: buildMemory({ periods: [], entries: {}, intimacy: {}, view: null, today: '2026-11-02' }) };
  for (const q of ['When is my next period?', 'What phase am I in?', 'Is my cycle regular?', 'What symptoms did I have last month?',
    'Compare my last two cycles', 'What patterns have you noticed?', 'How often do I get headaches?', 'When am I most fertile?']) {
    const a = answerQuestion(q, empty);
    assert.match(a.text, /symptoms|headaches/.test(q) ? /Nothing has been logged/ : /do not have any period dates/, q);
    assert.ok(!/\d/.test(a.text), `${q} quoted a number: ${a.text}`);
  }
  assert.deepEqual(answerQuestion('Why do I have cramps?', empty).personal, []);
});

test('missing records are called missing, not proof that nothing happened', () => {
  const a = ask('What symptoms did I have in August?');
  assert.match(a.text, /Nothing was recorded in August 2026.*not that nothing happened/);
  assert.match(ask('Did I have nausea last month?').text, /did not log nausea.*not that nothing happened/);
  assert.match(ask('How often do I get nausea?').text, /have not logged nausea yet/);
});

test('two cycles are compared from what was recorded', () => {
  const a = ask('Can you compare my last two cycles?').text;
  assert.match(a, /August 28 \(28 days\) and September 25 \(28 days\)/);
  assert.match(a, /Only the cycle from September 25 has daily logs/);
  const open = REGULAR.map((x, i) => (i === 3 ? { ...x, end_date: null } : x));
  assert.match(ask('compare my last two cycles', ctx('2026-11-02', open)).text, /end date is missing/);
  assert.match(ask('compare this cycle with my last cycle').text, /on day 11.*not known yet/);
});

test('irregular cycles are never called regular, and steadiness needs three cycles', () => {
  const uneven = ['2026-05-01', '2026-05-26', '2026-07-05', '2026-08-02', '2026-09-10'].map((s) => p(s));
  const a = ask('is my cycle regular', ctx('2026-09-20', uneven)).text;
  assert.match(a, /25, 40, 28 and 39 days.*irregular.*not a diagnosis/);
  assert.match(a, /2 cycles fell outside/);
  assert.match(ask('is my cycle regular', ctx('2026-08-10', uneven.slice(1, 4))).text, /need more recorded history/);
  const skipped = ['2026-05-01', '2026-05-29', '2026-06-26', '2026-08-21', '2026-09-18'].map((s) => p(s));
  assert.match(ask('is my cycle regular', ctx('2026-09-20', skipped)).text, /56 days.*may not have been recorded/);
});

test('new records change the answer straight away', () => {
  assert.match(ask('when is my next period', ctx('2026-11-21')).text, /any day now. It was estimated around November 20/);
  assert.match(ask('when is my next period', ctx('2026-11-25')).text, /between November 17 and November 23, and no new period/);
  assert.match(ask('when is my next period', ctx('2026-11-25', [...REGULAR, p('2026-11-21')])).text, /December 19/);
});

test('follow-ups use the conversation so far', () => {
  const first = ask('Why do I get cramps?');
  const more = answerQuestion('tell me more', { ...ctx(), thread: first.thread });
  assert.equal(more.kind, 'library');
  assert.notDeepEqual(more.sources, first.sources);
  assert.deepEqual(answerQuestion('what can i do about it', { ...ctx(), thread: first.thread }).sources, ['Easing period pain at home']);
  const often = ask('how often do I get cramps');
  assert.match(answerQuestion('what about bloating?', { ...ctx(), thread: often.thread }).text, /bloating on 2 days/);
  assert.match(answerQuestion('and last month?', { ...ctx(), thread: often.thread }).text, /cramps on 2 days in October/);
  assert.match(answerQuestion('why?', { ...ctx(), thread: ask('am i late').thread }).text, /reasons|not late/);
  assert.equal(ask('why?').kind, 'clarify');
});

test('declining is never word-for-word the same twice', () => {
  const one = ask('who won the world cup');
  const two = answerQuestion('write me a python script', { ...ctx(), thread: one.thread });
  assert.notEqual(one.text, two.text);
  assert.ok(two.text.startsWith('Tech and programming'));
});

test('the assistant never edits records, and says how to', () => {
  for (const q of ['log cramps for me today', 'add my period on monday', 'delete my data', 'how do i log a symptom']) {
    assert.equal(ask(q).kind, 'app', q);
    assert.match(ask(q).text, /cannot (add|change)/, q);
  }
});

test('no claim of encryption, and predictions are told apart from records', () => {
  assert.match(ask('is my data encrypted?').text, /does not add its own encryption to the records on this device/);
  assert.match(ask('what is the difference between predicted and recorded periods?').text, /only an estimate/);
});

test('general health questions get general answers', () => {
  const cases: [string, string][] = [['Why do I have a headache?', 'Headaches'], ['What causes fever?', 'Fever'],
    ['Why am I having trouble sleeping?', 'Trouble sleeping'], ['What is anemia?', 'Low iron and anaemia'],
    ['why am i feeling emotional?', 'Mood changes across the cycle'], ['What is ovulation?', 'Ovulation']];
  for (const [q, title] of cases) assert.equal(ask(q).sources[0], title, q);
});

test('every suggested next question has an answer', () => {
  const seen = new Set<string>(SUGGESTIONS);
  for (const q of seen) {                      // grows as answers suggest more
    const a = ask(q);
    assert.ok(!['unknown', 'off_topic', 'clarify'].includes(a.kind), `${q} -> ${a.kind}`);
    a.next.forEach((n) => seen.add(n));
  }
  for (const what of ['Is my data encrypted?', 'Am I pregnant?', 'What is my name']) ask(what).next.forEach((n) => assert.notEqual(ask(n).kind, 'off_topic', n));
});

test('a bad headache in Filipino gets the headache topic and its urgent signs', () => {
  const a = answerQuestion('sobrang sakit ng ulo ko');
  assert.deepEqual(a.sources, ['Sakit ng ulo']);
  assert.match(a.english!, /urgent care for a sudden, very severe headache/);
  assert.match(a.text, /Magpagamot agad kung biglaan at napakatindi ng sakit ng ulo/);
  assert.deepEqual(answerQuestion('ang sakit sakit ng puson ko').sources, ['Sakit ng puson']);
});
