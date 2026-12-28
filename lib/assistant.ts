/**
 * The SikLo assistant's answer engine. Runs entirely on the device: no network,
 * no account, works in airplane mode.
 *
 * An answer is built in this order:
 *   1. safety check   - crisis, urgent symptoms, and things SikLo must not answer
 *   2. what is asked  - lib/intents.ts sorts small talk, app help, off-topic,
 *                       questions about her own records, and health questions
 *   3. her records    - looked up in lib/history.ts and lib/cycleView.ts, which
 *                       do all the arithmetic; nothing is estimated in here
 *   4. the library    - the closest topic in lib/library/articles.ts
 *
 * A question asked in Filipino or Taglish is then answered in Filipino by
 * lib/filipino.ts: the same answer, in the language it was asked in.
 *
 * A topic can also be said another way: the library holds plainer words for each,
 * checked against the original when it is built (backend/another_way.md).
 *
 * `answerQuestion` is pure: the conversation so far is passed in and handed
 * back, and nothing is stored. Checked in assistant.test.ts.
 */
import { diffDays, parseDate } from './cycle';
import { averageCycle, averagePeriod, dateOfDay, TYPICAL_CYCLE, variation, type CycleView, type Phase } from './cycleView';
import {
  completeCycles, cycleRecords, cycleSummary, rangeIn, regularity, summariseRange, symptomHistory,
  type AskedRange, type CycleRecord, type RangeSummary, type Tally,
} from './history';
import { detailIn, sayDetail, topicOf, usesEstimate, type Said } from './details';
import { directTopic, inLibraryWords } from './everydayWords';
import { inFilipino, languageOf, suggestionBehind } from './filipino';
import { classify, isOnTopic, stem, subjectIn, wordsOf, type AppHelp, type Intent, type OffTopic, type Personal, type Social, type Subject } from './intents';
import { ANOTHER_WAY } from './library/anotherWay';
import { ARTICLES, REVIEWED_COUNT, SOURCE_NOTE, type Article } from './library/articles';
import { relevantPatterns, WINDOW_WORDS, type Memory } from './memory';
import { FIXED_REPLIES, isCrisis, safetyCheck, type SafetyKind } from './safety';
import type { DayEntry } from './tracking';
import type { Period } from './types';

export { isOnTopic };

/** Said under every library answer, because nobody with a licence has checked them yet. */
export const SOURCE_LABEL = REVIEWED_COUNT < ARTICLES.length ? 'Written by the SikLo team, not yet medically reviewed.' : 'SikLo health library.';

export const MEDICAL_NOTE =
  'SikLo is not a healthcare professional and cannot diagnose anything. For your own body, please see a qualified ' +
  'doctor, midwife or nurse.';

export interface AnswerContext {
  /** The person's cycle as the Today screen sees it, when they have saved dates. */
  view?: CycleView | null;
  /** What SikLo has worked out from her logs, so answers can be about her. */
  memory?: Memory | null;
  name?: string;
  /** Recorded periods and daily logs, read when a question needs them. */
  periods?: readonly Period[];
  entries?: Record<string, DayEntry>;
  today?: string;
  /** The conversation so far; pass back `answer.thread` from the last reply. */
  thread?: Thread;
}

/** What a follow-up like "why?" needs to know about the last answer. */
export interface Thread {
  article?: string;
  intent?: Personal;
  subject?: Subject;
  /** The last answer was urgent advice, which is repeated and never reworded. */
  flag?: SafetyKind;
  /** The language of the last question, for a follow-up too short to tell ("PCOS?"). */
  lang?: 'en' | 'fil';
  /** Off-topic replies given so far, so they are not worded the same twice. */
  declined: number;
}

/** What an answer rests on, so recorded facts, estimates and general reading are never confused. */
export type Basis = 'records' | 'estimate' | 'library' | 'app';

/** Exactly what a reply says, so it can be said again in Filipino. */
export type About =
  | { kind: 'safety'; flag: SafetyKind }
  | { kind: 'topic'; id: string; asked: string }
  | { kind: 'said'; detail: Said; id: string }
  | { kind: 'personal'; what: Personal; asked: string; subject?: Subject }
  | { kind: 'app'; what: AppHelp }
  | { kind: 'social'; what: Social }
  | { kind: 'off_topic'; what: OffTopic | null; times: number }
  | { kind: 'clarify' | 'empty' | 'unknown' };

export interface Answer {
  /** Where the reply came from, for the interface and for checks. */
  kind: 'safety' | 'cycle' | 'library' | 'app' | 'social' | 'clarify' | 'off_topic' | 'unknown';
  text: string;
  about: About;
  lang: 'en' | 'fil';
  /** The same reply in English, when `text` is in Filipino. */
  english?: string;
  /** Titles of the library topics used, if any. */
  sources: string[];
  /** Crisis replies are shown alone, with no follow-up suggestions. */
  crisis: boolean;
  /** Lines drawn from her own logs, shown under the answer. */
  personal: string[];
  /** False for crisis replies, small talk and app help, where a disclaimer would be out of place. */
  showMedicalNote: boolean;
  basis: Basis[];
  /** Questions worth asking next. */
  next: string[];
  /** The same answer in plainer words, where the library has them. */
  other?: string;
  thread: Thread;
}

// ---------- Retrieval ----------
const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'am', 'do', 'does', 'did', 'i', 'my', 'me', 'you', 'it', 'to',
  'of', 'in', 'on', 'for', 'and', 'or', 'be', 'can', 'what', 'why', 'how', 'when', 'where', 'should', 'would', 'if',
  'affect', 'affects', 'this', 'that', 'have', 'has', 'get', 'got', 'so', 'but', 'about', 'with', 'was', 'were', 'having', 'been', 'im', 've', 'm',
  'feel', 'feeling', 'experience', 'cause', 'causes', 'normal', 'make', 'makes', 'worse', 'better', 'mean', 'tell', 'explain', 'ba', 'ang', 'ng', 'sa',
  'before', 'after', 'during', 'around', 'only', 'just', 'now', 'used', 'use', 'days', 'day', 'week', 'month', 'every', 'time', 'times', 'right',
  'sometimes', 'always', 'bit', 'lot', 'much', 'many', 'long', 'while', 'keep', 'ok', 'okay', 'bad', 'know', 'think', 'really', 'very', 'since', 'still',
  'araw', 'buwan', 'lang', 'pag', 'kapag', 'tuwing', 'kung', 'may', 'meron', 'pwede', 'ilang', 'bago', 'pa', 'ito', 'akong', 'kong', 'wala', 'walang', 'dami', 'normal', 'ako', 'ko', 'na', 'po', 'yung', 'mga', 'bakit', 'ano', 'kailan', 'paano']);

interface Indexed { article: Article; keys: Set<string>; title: Set<string>; body: Set<string>; phrases: string[] }
const INDEX: readonly Indexed[] = ARTICLES.map((article) => ({
  article,
  keys: new Set(wordsOf(article.keywords).map(stem)),
  title: new Set(wordsOf(article.title).map(stem)),
  body: new Set(wordsOf(article.text).map(stem)),
  phrases: article.keywords.toLowerCase().split(',').map((k) => k.trim()).filter((k) => k.includes(' ')),
}));
/** Words that point at few topics say more about what is being asked than words in many. */
const RARITY = new Map<string, number>();
for (const { keys, title } of INDEX) for (const w of new Set([...keys, ...title])) RARITY.set(w, (RARITY.get(w) ?? 0) + 1);
const rarity = (w: string) => 1 / Math.sqrt(RARITY.get(w) ?? 1);

/** Words so general here that matching only them says nothing about what was asked. */
const WEAK = new Set(['period', 'cycle', 'regla', 'mens', 'menstrual', 'menstruation', 'monthly', 'sex']);

interface Scored { article: Article; score: number }

/** Library topics closest to the question, best first. */
export function retrieve(question: string, limit = 3): Scored[] {
  if (!isOnTopic(question)) return [];
  const words = wordsOf(inLibraryWords(question));
  const all = [...new Set(words.filter((w) => !STOP.has(w)).map(stem))];
  // "Period" is in nearly every question, so it only counts when nothing else was said
  const specific = all.filter((w) => !WEAK.has(w));
  const asked = specific.length ? specific : all;
  if (!asked.length) return [];
  const said = ` ${words.join(' ')} `;
  const scored = INDEX.map(({ article, keys, title, body, phrases }) => {
    let score = 0;
    let matched = 0;
    for (const w of asked) {
      const inKeys = keys.has(w), inTitle = title.has(w), inBody = body.has(w);
      if (inKeys) score += 1 + 3 * rarity(w);
      if (inTitle) score += 1 + 2 * rarity(w);
      else if (inBody) score += 0.4;
      if (inKeys || inTitle || inBody) matched += 1;
    }
    for (const p of phrases) if (said.includes(` ${p} `)) score += 3;
    return { article, score: score * (1 + matched / asked.length) };
  });
  return scored.filter((s) => s.score >= 2.6).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Topics about one situation. Sharing only "period" or "bleeding" with a question must not lead to them. */
const ONLY_IF: Record<string, RegExp> = {
  'bleeding-after-sex': /\b(sex\w*|intercourse|\w*talik\w*|coital|make love|penetrat\w*|nag ?do)\b/i,
  'bleeding-in-pregnancy': /\b(pregnan\w*|buntis\w*|\w*bubuntis|preggy|preggo|jontis|miscarr\w*|nakunan)\b/i,
  'basal-temperature': /\b(temp\w*|thermometer|bbt|basal|init ng katawan)\b/i,
  sleep: /\b(sleep\w*|insomnia|tulog\w*|\w*tulog|puyat\w*|antok\w*|awake|night\w*|gabi|rest\w*|tired|nap\w*|pawis\w*|sweat\w*|gising\w*|himbing)\b/i,
};

/** The one topic to answer with, or undefined when the match is only on "period". */
function bestTopic(question: string): Article | undefined {
  const direct = directTopic(question);
  if (direct) return ARTICLES.find((a) => a.id === direct);
  const top = retrieve(question).map((s) => s.article).find((a) => !ONLY_IF[a.id] || ONLY_IF[a.id].test(question));
  if (!top) return undefined;
  const specific = wordsOf(inLibraryWords(question)).filter((w) => !STOP.has(w)).map(stem).filter((w) => !WEAK.has(w));
  if (!specific.length) return top;
  const { keys, title, body } = INDEX.find((x) => x.article === top)!;
  // One word in passing is how a question about period length once got the topic on thermometers
  return specific.some((w) => keys.has(w) || title.has(w)) || specific.filter((w) => body.has(w)).length > 1 ? top : undefined;
}

// ---------- Wording helpers ----------
const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const listOf = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "November 15, 16 and 18", or just the first few when there are many. */
function dates(on: readonly string[]): string {
  const shown = on.slice(0, 5);
  const parts = shown.map((d, i) => (i > 0 && d.slice(0, 7) === shown[i - 1].slice(0, 7) ? String(Number(d.slice(8))) : fmt(d)));
  return on.length > shown.length ? `${parts.join(', ')} and ${on.length - shown.length} more` : listOf(parts);
}
const tallyWords = (t: Tally) => `${t.name.toLowerCase()} on ${plural(t.dates.length, 'day')}`;

/** A gap in the log says nothing about what happened, and SikLo says so. */
const GAP = 'That only means nothing was logged, not that nothing happened.';
const NO_DATES = 'I do not have any period dates saved on this device yet, so I cannot answer that about you. You can add them from Profile, under “Add or edit dates”.';

// ---------- Questions about the person's own cycle ----------
interface Reply { text: string; basis: Basis[]; next?: string[]; article?: string }

const PHASE_WORDS: Record<Phase, string> = {
  Period: 'your period',
  Follicular: 'the follicular phase, the stretch after your period when estrogen is rising',
  'Fertile window': 'your estimated fertile window, the days around ovulation',
  Luteal: 'the luteal phase, the stretch between ovulation and your next period',
  Late: 'the days after your estimated period date',
  Tracking: '',
};

const LATE_REASONS =
  'Common reasons for a later period include stress, illness, travel, poor sleep, changes in weight or exercise, and starting or stopping ' +
  'hormonal contraception. Pregnancy is another possibility if you have had sex that could lead to it, and a test is the only way to know. ' +
  'If periods stop for three months or more, it is worth a check-up.';

function nextPeriod(v: CycleView): Reply {
  if (v.estimateOff) {
    return { basis: ['app'], text: 'Date-based estimates are turned off for the life stage you recorded in setup, so I am not estimating a date. You can still log your periods, and change that in your setup answers.' };
  }
  if (!v.next) {
    return { basis: ['records'], text: `I cannot estimate yet. SikLo waits for three complete cycles so it never guesses, and you have ${plural(v.prediction.cycles_used, 'complete cycle')} recorded so far. Adding earlier start dates in Profile would help.` };
  }
  const days = diffDays(parseDate(v.today), parseDate(v.next.likely));
  if (v.today > v.next.to) {
    return { basis: ['estimate', 'records'], next: ['Why is my period late?', 'Is my cycle regular?'],
      text: `Your period was estimated between ${fmt(v.next.from)} and ${fmt(v.next.to)}, and no new period has been recorded since. If it has started, add the date and I will update the estimate. If it has not, cycles do shift, and the estimate can be off.` };
  }
  if (v.today >= v.next.from) {
    return { basis: ['estimate'], next: ['How accurate is this estimate?', 'What helps with cramps?'],
      text: `Your period could start any day now. It ${days < 0 ? 'was' : 'is'} estimated around ${fmt(v.next.likely)}, and anywhere from ${fmt(v.next.from)} to ${fmt(v.next.to)} would be ordinary. If it has started, add the date and I will update the estimate.` };
  }
  const when = days > 1 ? `in about ${plural(days, 'day')}` : days === 1 ? 'tomorrow' : 'today';
  const range = v.next.from === v.next.to ? '' : `, most likely between ${fmt(v.next.from)} and ${fmt(v.next.to)}`;
  const from = v.confirmed ? 'the ovulation day you confirmed' : `your last ${plural(Math.min(v.prediction.cycles_used, 6), 'complete cycle')}`;
  const wide = v.confidence === 1 ? ' Your cycle lengths have varied quite a bit, so treat the whole range as possible.' : '';
  return { basis: ['estimate'], next: ['How accurate is this estimate?', 'Is my cycle regular?'],
    text: `Your next period is estimated around ${fmt(v.next.likely)}, ${when}${range}. That is a projection from ${from}, not a confirmed date, so it can move.${wide}` };
}

function late(v: CycleView, askingWhy: boolean): Reply {
  const next = ['When should I see a doctor?', 'Is my cycle regular?'];
  if (!v.next) {
    const lead = v.estimateOff
      ? 'Estimates are turned off for the life stage you recorded, so I cannot say whether your period is late.'
      : 'I cannot tell whether you are late, because there is not enough history yet for an estimate.';
    return askingWhy
      ? { basis: ['records', 'library'], next, article: 'missed-period', text: `${lead} ${LATE_REASONS}` }
      : { basis: ['records'], next, text: `${lead} A test is the only way to rule out pregnancy if that is a possibility.` };
  }
  const days = diffDays(parseDate(v.next.likely), parseDate(v.today));
  if (days <= 0) {
    return { basis: ['estimate'], next: ['When is my next period?', 'Why do periods come late?'],
      text: `You are not late by SikLo's estimate. Your period is expected around ${fmt(v.next.likely)}${v.next.to > v.next.likely ? `, and anywhere up to ${fmt(v.next.to)} would still be ordinary` : ''}.` };
  }
  if (v.today <= v.next.to) {
    const lead = `Not late yet by SikLo's estimate. The middle of it was ${fmt(v.next.likely)}, ${plural(days, 'day')} ago, but anywhere up to ${fmt(v.next.to)} would still be ordinary.`;
    return askingWhy
      ? { basis: ['estimate', 'library'], next, article: 'missed-period', text: `${lead} ${LATE_REASONS}` }
      : { basis: ['estimate'], next: ['Why do periods come late?', 'When is my next period?'], text: `${lead} If you could be pregnant, a test is the only way to know.` };
  }
  const over = diffDays(parseDate(v.next.to), parseDate(v.today));
  const lead = `Your period was estimated between ${fmt(v.next.from)} and ${fmt(v.next.to)}, so it is ${plural(over, 'day')} past that range. One later cycle is common.`;
  return askingWhy
    ? { basis: ['estimate', 'library'], next, article: 'missed-period', text: `${lead} I cannot tell you the cause. ${LATE_REASONS}` }
    : { basis: ['estimate'], next: ['Why is my period late?', ...next.slice(0, 1)],
        text: `${lead} Cycles shift for many reasons, including stress, illness and travel, and the estimate itself can be off. A test is the only way to rule out pregnancy, and periods that stop for three months or more are worth a check-up.` };
}

function regular(v: CycleView, question: string, cycles: readonly CycleRecord[]): Reply {
  const r = regularity(v.cycles);
  const next = ['Can you compare my last two cycles?', 'What makes cycles irregular?'];
  if (r.verdict === 'unknown') {
    return { basis: ['records'], next: ['What counts as a regular cycle?', 'When is my next period?'],
      text: `I need more recorded history to judge that fairly. You have ${plural(r.lengths.length, 'complete cycle')} recorded, and it takes at least three to see a pattern. Keep adding your period dates and I can give you a more meaningful comparison.` };
  }
  const run = `Your last ${plural(r.lengths.length, 'complete cycle')} were ${listOf(r.lengths.map(String))} days`;
  const missing = r.possibleMissed
    ? ` One of them, ${r.possibleMissed} days, is about twice the others, so a period may not have been recorded. If that is right, adding it would change this picture.`
    : cycles.some((c) => !c.usable) ? ' At least one gap between your dates is too long or short to be a single cycle, so a date may be missing.' : '';
  // "Was my last cycle regular?" is about that one cycle against the others
  if (/\blast (complete )?cycle\b/i.test(question) && r.lengths.length > CYCLES_BEFORE_LAST) {
    const lastLength = r.lengths.at(-1)!, before = r.lengths.slice(0, -1);
    const usual = Math.round(before.reduce((s, x) => s + x, 0) / before.length);
    const off = lastLength - usual;
    const close = Math.abs(off) <= 4;
    return { basis: ['records'], next,
      text: `Your last complete cycle was ${lastLength} days. The ${plural(before.length, 'cycle')} before it averaged ${usual} days, so it was ${off === 0 ? 'right in line with' : `${plural(Math.abs(off), 'day')} ${off > 0 ? 'longer' : 'shorter'} than`} your usual${close ? '. A few days either way is common.' : ', which is a noticeable change. One different cycle is common; if it keeps happening, it is worth mentioning at a check-up.'}${missing}` };
  }
  const outside = r.outsideTypical
    ? ` ${plural(r.outsideTypical, 'cycle')} fell outside the ${TYPICAL_CYCLE[0]} to ${TYPICAL_CYCLE[1]} days that is typical for adults, which is worth mentioning at a check-up.`
    : '';
  const verdict =
    r.verdict === 'steady' ? `, a difference of ${plural(r.spread, 'day')} at most. That is a consistent pattern.`
    : r.verdict === 'fairly-steady' ? `. They differ by up to ${plural(r.spread, 'day')}, which is a fairly consistent pattern.`
    : `. They differ by up to ${plural(r.spread, 'day')}, and more than about 7 days is usually described as irregular. Many things can cause that, and it is not a diagnosis on its own. If it continues, a healthcare professional can help look into it.`;
  return { basis: ['records'], next, text: `${run}${verdict}${outside}${missing}` };
}
const CYCLES_BEFORE_LAST = 2;

function compare(v: CycleView, question: string, cycles: readonly CycleRecord[], entries: Record<string, DayEntry>, today: string): Reply {
  const done = completeCycles(cycles);
  const running = cycles.at(-1)!;
  const wantsCurrent = /\b(this|current) cycle\b/i.test(question);
  if (!done.length) {
    return { basis: ['records'], text: 'I need at least two recorded cycles to compare, and you do not have a complete one yet. A cycle is complete once the next period start is recorded.' };
  }
  const pair: [CycleRecord, CycleRecord] | null =
    wantsCurrent || done.length === 1 ? [done.at(-1)!, running] : [done.at(-2)!, done.at(-1)!];
  const [a, b] = pair;
  const current = b.length === null;
  const lines: string[] = [];
  const name = (c: CycleRecord) => `the cycle from ${fmt(c.start)}`;
  lines.push(current
    ? `Your last complete cycle, from ${fmt(a.start)}, was ${a.length} days. The one under way started on ${fmt(b.start)} and is on day ${v.cycleDay}, so its length is not known yet.`
    : `Your last two complete cycles started on ${fmt(a.start)} (${a.length} days) and ${fmt(b.start)} (${b.length} days)${a.length === b.length ? ', the same length' : `, so the later one was ${plural(Math.abs(b.length! - a.length!), 'day')} ${b.length! > a.length! ? 'longer' : 'shorter'}`}.`);
  if (a.periodDays && b.periodDays) {
    lines.push(a.periodDays === b.periodDays
      ? `Your period lasted ${plural(a.periodDays, 'day')} in both.`
      : `Your period lasted ${plural(a.periodDays, 'day')} and then ${plural(b.periodDays, 'day')}.`);
  } else lines.push('I cannot compare how long the periods lasted, because an end date is missing.');

  const sa = cycleSummary(entries, a, today), sb = cycleSummary(entries, b, today);
  if (!sa.daysLogged && !sb.daysLogged) lines.push('No symptoms or moods were logged in either, so I can only compare the dates.');
  else if (!sa.daysLogged || !sb.daysLogged) {
    const has = sa.daysLogged ? a : b;
    lines.push(`Only ${name(has)} has daily logs, so the symptoms cannot be compared fairly.`);
  } else {
    const say = (s: RangeSummary) => [...s.symptoms.slice(0, 3), ...s.moods.slice(0, 1)].map(tallyWords);
    const [wa, wb] = [say(sa), say(sb)];
    lines.push(`In the first you logged ${wa.length ? listOf(wa) : 'no symptoms'}; in the second, ${wb.length ? listOf(wb) : 'no symptoms'}.`);
    const heavy = (s: RangeSummary) => s.flow.find((f) => f.name === 'heavy')?.dates.length ?? 0;
    if (heavy(sa) || heavy(sb)) lines.push(`Heavy flow was logged on ${heavy(sa)} and ${plural(heavy(sb), 'day')}.`);
    if (Math.abs(sa.daysLogged - sb.daysLogged) >= 3) lines.push(`You logged ${plural(sa.daysLogged, 'day')} in one and ${sb.daysLogged} in the other, so some of the difference may just be logging.`);
  }
  return { basis: ['records'], next: ['Is my cycle regular?', 'What patterns have you noticed?'], text: lines.join(' ') };
}

function patterns(v: CycleView, memory: Memory | null | undefined): Reply {
  const seen = (memory?.patterns ?? []).filter((p) => p.key !== 'logging');
  const r = regularity(v.cycles);
  const lines = seen.map((p) => p.summary);
  if (r.verdict === 'steady') lines.push('Your recent cycle lengths have been consistent.');
  if (r.verdict === 'irregular') lines.push('Your cycle length changes noticeably from one cycle to the next.');
  if (!lines.length) {
    return { basis: ['records'], next: ['What should I log?', 'When is my next period?'],
      text: 'I have not seen enough to call anything a pattern yet. A symptom needs to be logged at least twice, and cycle length needs two complete cycles. A quick log each day is what makes patterns show up.' };
  }
  const thin = seen.some((p) => p.confidence === 'low') ? ' Some of these rest on only a few entries, so they may change as you log more.' : '';
  return { basis: ['records'], next: ['Can you compare my last two cycles?', 'Is my cycle regular?'],
    text: `Here is what stands out in what you have recorded:\n${lines.slice(0, 6).map((l) => `• ${l}`).join('\n')}\nThese are observations from your logs, not conclusions about your health.${thin}` };
}

function range(asked: AskedRange, entries: Record<string, DayEntry>, question: string, subject: Subject | undefined): Reply {
  const s = summariseRange(entries, asked.from, asked.to);
  const next = ['What patterns have you noticed?', 'Can you compare my last two cycles?'];
  if (!s.daysLogged) return { basis: ['records'], next, text: `Nothing was recorded ${asked.label}. ${GAP}` };
  if (subject) {
    const found = s[subject.kind].find((t) => t.name === subject.name);
    return { basis: ['records'], next, text: found
      ? `Yes. You logged ${subject.name.toLowerCase()} on ${plural(found.dates.length, 'day')} ${asked.label}: ${dates(found.dates)}.`
      : `You did not log ${subject.name.toLowerCase()} ${asked.label}. ${GAP}` };
  }
  const q = question.toLowerCase();
  const only = /\bnotes?\b|\b(write|wrote)\b/.test(q) ? 'notes' : /\bmoods?\b/.test(q) ? 'moods' : /\b(flow|heavy)\b/.test(q) ? 'flow' : /\bpain\b/.test(q) ? 'pain' : /\bsymptoms?\b/.test(q) ? 'symptoms' : 'all';
  const line = (label: string, ts: readonly Tally[]) => (ts.length ? `• ${label}: ${ts.map((t) => `${t.name.toLowerCase()} (${dates(t.dates)})`).join('; ')}` : '');
  const parts: string[] = [];
  if (only === 'symptoms' || only === 'all') parts.push(line('Symptoms', s.symptoms), line('Pain', s.pain));
  if (only === 'pain') parts.push(line('Pain', s.pain), line('Symptoms', s.symptoms));
  if (only === 'moods' || only === 'all' || only === 'symptoms') parts.push(line('Moods', s.moods));
  if (only === 'flow' || only === 'all') parts.push(line('Flow', s.flow));
  if (only === 'notes' || only === 'all') parts.push(...s.notes.slice(0, 6).map((n) => `• ${fmt(n.date)}: “${n.note}”`));
  const shown = parts.filter(Boolean);
  if (!shown.length) {
    const what = only === 'all' ? 'details' : only;
    return { basis: ['records'], next, text: `You logged on ${plural(s.daysLogged, 'day')} ${asked.label}, but no ${what} were recorded. ${GAP}` };
  }
  return { basis: ['records'], next, text: `${sentence(asked.label)} you logged on ${plural(s.daysLogged, 'day')}:\n${shown.join('\n')}` };
}

function history(subject: Subject, ctx: Required<Pick<AnswerContext, 'entries' | 'periods' | 'today'>>, v: CycleView): Reply {
  const h = symptomHistory(ctx.entries, ctx.periods, v, ctx.today, subject.name, subject.kind);
  const word = subject.name.toLowerCase();
  const next = ['What patterns have you noticed?', 'What symptoms did I have last month?'];
  if (!h.dates.length) return { basis: ['records'], next, text: `You have not logged ${word} yet. ${GAP} Adding it when it happens will let me show you when it tends to appear.` };
  const lines = [`You have logged ${word} on ${plural(h.dates.length, 'day')}${h.cyclesLogged > 1 ? `, in ${h.cyclesWith} of the ${h.cyclesLogged} cycles that have daily logs` : ''}, most recently on ${fmt(h.dates.at(-1)!)}.`];
  if (h.window) lines.push(`Most of those days fell ${WINDOW_WORDS[h.window]}.`);
  else if (h.dates.length >= 3) lines.push('They are spread across your cycle rather than gathered in one part of it.');
  if (h.perCycle.length >= 2) lines.push(`Cycle by cycle: ${h.perCycle.map((c) => `${c.days} from ${fmt(c.start)}${c.running ? ' (still going)' : ''}`).join(', ')}.`);
  if (h.dates.length < 3) lines.push('That is not enough to call it a pattern.');
  return { basis: ['records'], next, text: lines.join(' ') };
}

function concerns(v: CycleView | null | undefined): Reply {
  const general = ARTICLES.find((a) => a.id === 'when-to-see-doctor')!.text;
  const flags = v?.flags.filter((f) => !f.key.startsWith('missing_data')) ?? [];
  const mine = flags.length ? `From what you have recorded, this is worth mentioning at a check-up: ${listOf(flags.map((f) => f.title.charAt(0).toLowerCase() + f.title.slice(1)))}. ` : '';
  return { basis: flags.length ? ['records', 'library'] : ['library'], article: 'when-to-see-doctor', next: ['What signs need urgent care?', 'How do I prepare for a check-up?'], text: `${mine}${general}` };
}

function personalReply(what: Personal, question: string, subject: Subject | undefined, ctx: AnswerContext): Reply | null {
  if (what === 'my_concerns') return concerns(ctx.view);
  const v = ctx.view;
  if (!v) {
    if (what === 'why_late' || what === 'late') return { basis: ['library'], article: 'missed-period', text: `I do not have any period dates saved, so I cannot say whether yours is late. ${LATE_REASONS}` };
    const logged = ctx.entries && Object.keys(ctx.entries).length > 0;
    if ((what === 'range' || what === 'symptom_history') && !logged) return { basis: ['records'], text: 'Nothing has been logged on this device yet, so there is nothing to look back on. You can log how you feel from Today or by tapping a day in Calendar.' };
    if (!(what === 'range' && logged)) return { basis: ['records'], text: NO_DATES };
  }
  const today = ctx.today ?? v?.today ?? '';
  const periods = ctx.periods ?? [];
  const entries = ctx.entries ?? {};
  if (what === 'range') {
    const month = { from: '', to: today, label: 'in the past 30 days' };
    month.from = new Date(parseDate(today).getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
    return range(rangeIn(question, periods, today) ?? month, entries, question, subject);
  }
  if (!v) return null;
  const cycles = cycleRecords(periods, today);
  switch (what) {
    case 'cycle_day':
      return { basis: ['records'], next: ['What phase am I in?', 'When is my next period?'],
        text: `You are on day ${v.cycleDay} of your cycle, counting from ${fmt(v.cycleStart)}.` };
    case 'phase': {
      if (v.phase === 'Tracking') {
        return { basis: ['records'], next: ['What are the phases of a cycle?', 'How does SikLo estimate dates?'],
          text: `You are on day ${v.cycleDay}, counting from ${fmt(v.cycleStart)}. ${v.estimateOff
            ? 'Estimates are turned off for the life stage you recorded, so I am not placing you in a phase.'
            : 'I cannot place you in a phase yet, because that needs an estimate, and an estimate needs three complete cycles.'}` };
      }
      const recorded = v.phase === 'Period';
      return { basis: recorded ? ['records'] : ['estimate'], next: ['What are the phases of a cycle?', 'When is my next period?'],
        text: recorded
          ? `You are on day ${v.cycleDay} of your cycle, which is ${PHASE_WORDS.Period}, based on the start date you recorded.`
          : `You are on day ${v.cycleDay} of your cycle, which puts you in ${PHASE_WORDS[v.phase]}. This is an estimate from your ${v.confirmed ? 'confirmed ovulation day' : 'recent cycle lengths'}, and SikLo cannot see your hormones, so the real timing may be a few days different.` };
    }
    case 'last_period': {
      const c = cycles.at(-1);
      const lasted = c?.periodDays ? ` It lasted ${plural(c.periodDays, 'day')}.` : c ? ' No end date is recorded for it.' : '';
      const ago = v.cycleDay - 1;
      return { basis: ['records'], next: ['When is my next period?', 'How long do my periods last?'],
        text: `Your most recent period started on ${fmt(v.cycleStart)}, which was ${ago === 0 ? 'today' : `${plural(ago, 'day')} ago`}.${lasted}` };
    }
    case 'next_period': return nextPeriod(v);
    case 'late': return late(v, false);
    case 'why_late': return late(v, true);
    case 'cycle_length': {
      const avg = averageCycle(v);
      if (avg === null) return { basis: ['records'], text: 'I do not have a complete cycle recorded yet, so I cannot tell you your usual length. Two period start dates in a row is enough to work out the first one.' };
      const spread = variation(v);
      return { basis: ['records'], next: ['Is my cycle regular?', 'What is a normal cycle length?'],
        text: `Your cycles have averaged about ${plural(avg, 'day')} across the ${plural(v.cycles.length, 'cycle')} you have logged${spread ? `, varying by roughly ${plural(spread, 'day')}` : ''}. Your recent cycles ran ${Math.min(...v.cycles)} to ${Math.max(...v.cycles)} days.` };
    }
    case 'period_length': {
      const avg = averagePeriod(v);
      if (avg === null) return { basis: ['records'], text: 'None of your logged periods has an end date yet, so I cannot tell you a usual length. Adding end dates in Profile would let me.' };
      const lo = Math.min(...v.periodLengths), hi = Math.max(...v.periodLengths);
      const long = hi > 7 ? ' A period longer than 7 days is worth mentioning at a check-up.' : '';
      return { basis: ['records'], next: ['Is my cycle regular?', 'How long do periods usually last?'],
        text: `Your periods have lasted about ${plural(avg, 'day')} on average, across the ${v.periodLengths.length} you have logged with an end date${lo === hi ? '' : `, ranging from ${lo} to ${hi} days`}.${long}` };
    }
    case 'fertile': {
      if (v.estimateOff) return { basis: ['app'], text: 'Estimates are turned off for the life stage you recorded, so I am not showing a fertile window.' };
      if (!v.fertile || !v.ovulationDay) return { basis: ['records'], next: ['What are signs of ovulation?'], text: 'I cannot estimate a fertile window yet; that needs three complete cycles. Signs such as clearer, stretchy discharge are worth noticing in the meantime.' };
      const on = (day: number) => fmt(dateOfDay(v.cycleStart, day));
      return { basis: ['estimate'], next: ['What are signs of ovulation?', 'When is my next period?'],
        text: `Based on ${v.confirmed ? 'the ovulation day you confirmed' : 'your recent cycles'}, your fertile window is estimated around ${on(v.fertile[0])} to ${on(v.fertile[1])}, with ovulation near ${on(v.ovulationDay)}. These are estimates from dates alone, they shift between cycles, and they are not a method of birth control.` };
    }
    case 'regular': return regular(v, question, cycles);
    case 'compare': return cycles.length ? compare(v, question, cycles, entries, today) : { basis: ['records'], text: NO_DATES };
    case 'patterns': return patterns(v, ctx.memory);
    case 'symptom_history': return subject ? history(subject, { entries, periods, today }, v) : patterns(v, ctx.memory);
  }
}

// ---------- The app itself ----------
const APP_HELP: Record<AppHelp, { text: string; next: string[] }> = {
  features: {
    text: 'SikLo keeps a private record of your cycle and helps you make sense of it. You can:\n' +
      '• Record period start and end dates\n• Log flow, mood, symptoms, pain and temperature, with a note\n' +
      '• See an estimate of your next period, fertile window and phase\n• Look back month by month in Calendar\n• Set a reminder for a daily pill or a pregnancy test\n' +
      '• See patterns and things worth raising at a check-up in Insights\n' +
      '• Ask me about your records or menstrual health in general\n• Share your calendar with someone you trust\nEverything but sharing works offline, and your records stay on this device.',
    next: ['What patterns have you noticed?', 'How do I log a symptom?'],
  },
  privacy: {
    text: 'No account needed. Your dates, logs and questions stay on this device. If you share your calendar, only what you choose is sent, and only the person with your link and code can read it. A backup file leaves only if you save one. This chat is not saved: it is gone when you leave the screen. Anyone who can unlock this device can open SikLo, so use a screen lock. The phone app can also ask for its own code: go to Profile, then “App lock”.',
    next: ['Is my data encrypted?', 'How do I delete my data?'],
  },
  encryption: {
    text: 'SikLo does not add its own encryption to the records on this device. They are protected by whatever protects your device, so a screen lock matters. In the phone app you can turn on a lock with its own code, in Profile. It keeps people out of the app but does not encrypt the records. A backup file is encrypted, with a password you choose. A calendar you share is encrypted on this device before it is sent, and opens only with the link and its code.',
    next: ['Who can see my data?', 'How do I delete my data?'],
  },
  offline: {
    text: 'Yes, everything works without internet: logging, estimates, Insights and this chat. Your records and the health library are on the device, so airplane mode makes no difference. Only sharing your calendar needs a connection.',
    next: ['Who can see my data?', 'What can this app do?'],
  },
  delete: {
    text: 'I cannot change or delete records myself. To remove one day, open it in Calendar. To erase everything, go to Profile and choose “Delete my data”. That cannot be undone.',
    next: ['Who can see my data?'],
  },
  export: {
    text: 'SikLo has no cloud backup, so your records live only on this device unless you make a copy. Go to Profile, then “Back up records”: it makes an encrypted file with a password you choose, and “Restore a backup” reads it again, on the website or in the phone app. For a check-up, Insights gathers your cycle lengths and the things worth raising, and you can show that screen.',
    next: ['How do I prepare for a check-up?'],
  },
  sharing: {
    text: 'You can share your calendar, and stop at any time. You choose who, and what they see. They get one link and a code, and your new dates reach them by themselves.',
    next: ['Who can see my data?'],
  },
  reminders: {
    text: 'The SikLo phone app can remind you, if you turn it on in Profile, under “Reminders”: two days before your estimated period, once a day to check in, for a daily pill at the time you enter, and for a pregnancy test on a day you choose. The words on the screen never mention any of these. The website cannot send reminders, but Today shows how many days are left and any pill or test that is due.',
    next: ['When is my next period?'],
  },
  change_record: {
    text: 'I cannot add or change records from this chat, so nothing gets logged by accident. For today, open Today and tap Flow, Mood, Symptoms or Temp. For another day, open Calendar and tap the date. To edit period dates, go to Profile, then “Add or edit dates”.',
    next: ['What should I log?', 'What can this app do?'],
  },
  accuracy: {
    text: 'SikLo takes the middle value of your last few cycle lengths and counts forward from your last period. It shows a range of days that allows for how much your cycles have varied and how much most people\'s do, because no app can know the exact day. It needs three complete cycles first, and it updates each time you record a new period. It is never a guarantee, and it is not birth control.',
    next: ['When is my next period?', 'Is my cycle regular?'],
  },
  prediction_vs_record: {
    text: 'A recorded period is one you entered, so it is a fact in your history. A predicted date is SikLo counting forward from those records, so it is only an estimate and can be wrong. In Calendar, filled days are recorded and outlined days are estimates. Only recorded periods are used to work out your averages and the next estimate.',
    next: ['How accurate is this estimate?', 'When is my next period?'],
  },
};

// ---------- Small talk and other subjects ----------
const HOW_FEELING = ['Why do I get cramps?', 'What patterns have you noticed?'];
function socialReply(what: Social, ctx: AnswerContext): { text: string; next: string[] } {
  const who = ctx.name ? `, ${ctx.name}` : '';
  switch (what) {
    case 'greeting': return { text: `Hi${who}! How are you feeling today?`, next: ['When is my next period?', 'What patterns have you noticed?'] };
    case 'how_are_you': return { text: "I'm doing well, thank you for asking! How are you feeling today?", next: HOW_FEELING };
    case 'thanks': return { text: "You're welcome! I'm always happy to help.", next: [] };
    case 'goodbye': return { text: `Take care${who}. I'll be here whenever you need me.`, next: [] };
    case 'praise': return { text: "That's kind of you, thank you! I'm glad to be useful.", next: [] };
    case 'sorry': return { text: 'No need to apologise. Ask me anything you like, in whatever words come to you.', next: [] };
    case 'support': return { text: "I'm sorry, that sounds hard. Be gentle with yourself, and lean on someone you trust if you can. If it is showing up in your sleep or mood, you can log that here too. Would you like to talk about how you're feeling?", next: ['Why am I feeling emotional?', 'How can I sleep better?'] };
    case 'okay': return { text: "Alright! I'm here if anything else comes to mind.", next: [] };
    case 'who_are_you': return {
      text: "I'm SikLo, the menstrual health assistant built into this app. I'm software, not a person or a doctor. I can explain cycles and symptoms, and tell you what your own records show, all on this device.",
      next: ['What can this app do?', 'Who can see my data?'] };
  }
}

const SUBJECT_WORDS: Record<OffTopic, string> = {
  maths: 'general problem-solving', code: 'tech and programming', sport: 'sports', cooking: 'cooking',
  travel: 'travel', fun: 'entertainment', trivia: 'general knowledge',
};
/** Declines, warmly and briefly, and not in the same words each time. */
function declineText(what: OffTopic | null, times: number): string {
  const about = what ? SUBJECT_WORDS[what] : 'that';
  const lines = [
    `I'm mainly here for menstrual health and cycle tracking, so ${what ? `${about} isn't my specialty` : "that one is outside what I know"}. I'm happy to help with your cycle, a symptom, or how the app works.`,
    `${sentence(about)} is a bit outside what I can help with. If anything about your cycle or how you're feeling comes up, I'm all ears.`,
    `I'd only be guessing on that one, so I'll leave it to someone better placed. Your cycle, symptoms and logs are what I know best.`,
  ];
  return lines[times % lines.length];
}

// ---------- Library answers ----------
const RELATED: Record<string, string[]> = {
  cramps: ['What helps with cramps?', 'How often do I get cramps?'],
  'mood-changes': ['What is PMS?', 'What symptoms did I have last month?'],
  pcos: ['What makes cycles irregular?', 'Is my cycle regular?'],
  'irregular-periods': ['Is my cycle regular?', 'What is PCOS?'],
  ovulation: ['When am I most fertile?', 'What are signs of ovulation?'],
  'cycle-phases': ['What phase am I in?', 'What is ovulation?'],
};
const DEFAULT_NEXT = ['When should I see a doctor?', 'What patterns have you noticed?'];

/** What her own logs add to a library answer; observations, never conclusions. */
function personalLines(ctx: AnswerContext, question: string, subject: Subject | null): string[] {
  const lines = ctx.memory ? relevantPatterns(ctx.memory, question).map((p) => p.summary) : [];
  const mentioned = subject?.name.toLowerCase();
  if (subject && ctx.view && ctx.entries && ctx.periods && !lines.some((l) => l.toLowerCase().includes(mentioned!))) {
    const h = symptomHistory(ctx.entries, ctx.periods, ctx.view, ctx.today ?? ctx.view.today, subject.name, subject.kind);
    if (h.dates.length) lines.unshift(`You have logged ${mentioned} on ${plural(h.dates.length, 'day')}, most recently ${fmt(h.dates.at(-1)!)}.`);
  }
  return lines.slice(0, 2);
}

/** Bodily questions that name no topic: point them at the closest one. */
const NEAREST: [RegExp, string][] = [
  [/\b(emotional|sad|moody|angry|lonely|overwhelmed|cry\w*|low|down)\b/, 'mood-changes'],
  [/\b(sleep\w*|insomnia|awake)\b/, 'sleep'],
  [/\b(tired|weak|energy|exhausted)\b/, 'fatigue'],
  [/\b(stressed|worried|stress)\b/, 'stress'],
  [/\bdizzy\b/, 'dizziness'],
];

// ---------- Putting an answer together ----------
/** Asking for the last answer in other words. */
const ANOTHER = new RegExp(`^(please |can you |could you |pls )*(${[
  "(say|put|explain|word|tell me) (it|that|this)( to me)? (another way|in (another|a different|a simpler) way|differently|(more )?simply|simpler|in (simple|simpler|plain|other) (words|terms|english))",
  'simpler|in other words|another way|in simple words',
  "i (don'?t|do not|didn'?t|did not) (get|understand)( it| that)?",
  '(paki ?paliwanag|ipaliwanag mo|sabihin mo)( ito| iyan| yan)? (nang|ng|sa) (mas )?(simple|simpleng (salita|paraan)|madali|madaling (salita|paraan)|ibang (salita|paraan))',
  'mas simple(ng salita)?|(hindi|di) ko (po )?(ma|na)?(i)?intindihan( yan| iyan| iyon)?',
].join('|')})( please| pls| po| naman)*[.?!]*$`, 'i');
const asksAgain = (q: string) => ANOTHER.test(q.trim().replace(/’/g, "'"));

export function answerQuestion(question: string, ctx: AnswerContext = {}): Answer {
  let lang = languageOf(question) ?? ctx.thread?.lang ?? 'en';
  if (asksAgain(question) && !safetyCheck(question)) {
    if (ctx.thread?.flag) lang = ctx.thread.lang ?? lang;   // urgent advice again, in the language it was given in
    // The other wordings are in English only, and the talk goes on in the person's language
    else if (ctx.thread) return inOtherWords(ctx.thread, question, lang);
  }
  const answer = answerInEnglish(suggestionBehind(question) ?? question, ctx);
  return lang === 'fil' ? inFilipino(answer, ctx) : { ...answer, thread: { ...answer.thread, lang } };
}

function inOtherWords(thread: Thread, asked: string, lang: 'en' | 'fil'): Answer {
  const topic = ARTICLES.find((a) => a.id === thread.article);
  const rest = { personal: [], crisis: false, lang: 'en' as const, thread: { ...thread, lang } };
  return topic
    ? { ...rest, kind: 'library', about: { kind: 'topic', id: topic.id, asked }, text: ANOTHER_WAY[topic.id], sources: [topic.title], showMedicalNote: true, basis: ['library'], next: RELATED[topic.id] ?? DEFAULT_NEXT }
    : { ...rest, kind: 'unknown', about: { kind: 'clarify' }, text: 'I only have one wording for that answer. Tell me which part is unclear, or ask it in a different way.', sources: [], showMedicalNote: false, basis: [], next: [] };
}

function answerInEnglish(question: string, ctx: AnswerContext): Answer {
  const asked = question.trim();
  const before: Thread = ctx.thread ?? { declined: 0 };
  const make = (part: Partial<Answer> & Pick<Answer, 'kind' | 'text' | 'about'>): Answer => ({
    sources: [], personal: [], crisis: false, showMedicalNote: false, basis: [], next: [], lang: 'en', thread: before, ...part,
  });
  if (!asked) return make({ kind: 'unknown', about: { kind: 'empty' }, text: 'Ask me anything about cycles, symptoms, or what you have logged.' });

  // 1. Safety first, whatever else the message says
  const flag = safetyCheck(asked) ?? (asksAgain(asked) ? before.flag : undefined);
  if (flag) {
    const crisis = isCrisis(flag);
    const next = flag === 'pregnancy' ? ['What are early signs of pregnancy?', 'When should I take a pregnancy test?'] : [];
    return make({ kind: 'safety', about: { kind: 'safety', flag }, text: FIXED_REPLIES[flag], crisis, showMedicalNote: !crisis, next, thread: { flag, declined: before.declined } });
  }

  const libraryAnswer = (article: Article, q: string): Answer => {
    const subject = subjectIn(q);
    return make({
      kind: 'library', about: { kind: 'topic', id: article.id, asked: q }, text: article.text, other: ANOTHER_WAY[article.id], sources: [article.title], personal: personalLines(ctx, q, subject),
      showMedicalNote: true, basis: ['library'],
      next: (RELATED[article.id] ?? DEFAULT_NEXT).filter((n) => n.toLowerCase() !== q.toLowerCase()),
      thread: { article: article.id, subject: subject ?? undefined, declined: before.declined },
    });
  };
  const personal = (what: Personal, q: string, subject?: Subject): Answer | null => {
    const r = personalReply(what, q, subject, ctx);
    return r && make({
      kind: 'cycle', about: { kind: 'personal', what, asked: q, subject }, text: r.text, basis: r.basis, next: r.next ?? [], showMedicalNote: true,
      thread: { article: r.article, intent: what, subject, declined: before.declined },
    });
  };

  // 2. A detail the person already gave, such as "2 weeks late", is answered from that detail
  const today = ctx.today ?? ctx.view?.today ?? '';
  const detail = detailIn(asked, today);
  if (detail && !(detail.what === 'last_start' && detail.date === ctx.view?.cycleStart)) {
    const topic = ARTICLES.find((a) => a.id === topicOf(detail))!;
    return make({
      kind: 'library', about: { kind: 'said', detail, id: topic.id }, text: sayDetail(detail, ctx.view, today, 'en'), sources: [topic.title], showMedicalNote: true,
      basis: usesEstimate(detail, ctx.view) ? ['library', 'estimate'] : ['library'], next: RELATED[topic.id] ?? DEFAULT_NEXT, thread: { article: topic.id, declined: before.declined },
    });
  }

  // 3. What is being asked
  let intent: Intent = classify(asked);
  // The start they named is the one already recorded, so the records can answer
  if (detail?.what === 'last_start' && detail.asksNext) intent = { kind: 'personal', what: 'next_period' };

  // "What about last month?" or "and headaches?" carries on from the last question
  const more = /^(and|what about|how about|paano (naman )?(ang|yung)|eh|e|at)\b/i.test(asked) || wordsOf(asked).length <= 2;
  if (more && (intent.kind === 'health' || intent.kind === 'personal')) {
    const subject = subjectIn(asked) ?? undefined;
    const time = rangeIn(asked, ctx.periods ?? [], ctx.today ?? ctx.view?.today ?? '2000-01-01');
    if (time && (before.intent === 'range' || before.intent === 'symptom_history' || before.subject)) intent = { kind: 'personal', what: 'range', subject: before.subject };
    else if (subject && (before.intent === 'symptom_history' || before.intent === 'range')) intent = { kind: 'personal', what: 'symptom_history', subject };
  }

  switch (intent.kind) {
    case 'social': {
      const r = socialReply(intent.what, ctx);
      return make({ kind: 'social', about: intent, text: r.text, next: r.next });
    }
    case 'app': {
      const r = APP_HELP[intent.what];
      return make({ kind: 'app', about: intent, text: r.text, next: r.next, basis: ['app'], thread: { declined: before.declined } });
    }
    case 'off_topic':
      return make({ kind: 'off_topic', about: { kind: 'off_topic', what: intent.what, times: before.declined }, text: declineText(intent.what, before.declined), thread: { ...before, declined: before.declined + 1 } });
    case 'personal': {
      const a = personal(intent.what, asked, intent.subject);
      if (a) return a;
      break;
    }
    case 'follow_up': {
      const last = ARTICLES.find((a) => a.id === before.article);
      if (intent.what === 'normal' && (last || before.intent)) return personal('my_concerns', asked)!;
      if (intent.what === 'why' && before.intent) {
        if (before.intent === 'late' || before.intent === 'next_period') return personal('why_late', asked)!;
        if (before.intent === 'regular' || before.intent === 'cycle_length' || before.intent === 'compare') return libraryAnswer(ARTICLES.find((a) => a.id === 'irregular-periods')!, 'irregular');
      }
      if (last && intent.what !== 'unclear') {
        // The next closest topic, so "tell me more" adds something instead of repeating
        const wanted = intent.what === 'what_to_do' && ['cramps', 'pelvic-pain', 'headaches', 'back-leg-pain'].includes(last.id) ? 'pain-relief' : null;
        const related = ARTICLES.find((a) => a.id === wanted) ?? retrieve(`${last.title} ${last.keywords}`, 4).map((s) => s.article).find((a) => a.id !== last.id);
        if (related) return libraryAnswer(related, related.title);
      }
      return make({
        kind: 'clarify', about: { kind: 'clarify' }, next: ['Why do I get cramps?', 'When is my next period?', 'What can this app do?'],
        text: 'I want to be sure I understand. Could you tell me a little more: is it about a symptom you are having, your period dates, or something you logged?',
      });
    }
  }

  // 4. The library
  if (!isOnTopic(asked)) {
    return make({ kind: 'off_topic', about: { kind: 'off_topic', what: null, times: before.declined }, text: declineText(null, before.declined), thread: { ...before, declined: before.declined + 1 } });
  }
  const long = directTopic(asked) ? null : /\b(period|bleed\w*|mens|regla|dinudugo)\b.*?\b(\d+) (?:days?|araw)\b/i.exec(asked)
    ?? /(\b)(\d+) (?:days?|araw)\b.*?\b(?:period|bleed\w*|mens|regla|dinudugo)\b/i.exec(asked);
  const hit = long && Number(long[2]) > 7 ? ARTICLES.find((a) => a.id === 'heavy-bleeding') : bestTopic(asked);
  const nearest = NEAREST.find(([re]) => re.test(asked.toLowerCase()))?.[1];
  const article = hit ?? ARTICLES.find((a) => a.id === nearest);
  if (article) return libraryAnswer(article, asked);
  return make({
    kind: 'unknown', about: { kind: 'unknown' }, showMedicalNote: true, next: ['What are the phases of a cycle?', 'When should I see a doctor?'],
    text:
      'That is a fair question, but I do not have a topic covering it yet. A healthcare professional is the right place ' +
      'to ask about anything specific to your body. I can explain how cycles work, common symptoms, or what you have logged.',
  });
}

export { SOURCE_NOTE };

/** Starter questions offered on the assistant screen. */
export const SUGGESTIONS: readonly string[] = [
  'When is my next period?',
  'What phase am I in?',
  'Is my cycle regular?',
  'What patterns have you noticed?',
  'Why do I get cramps?',
  'When should I see a doctor?',
];
