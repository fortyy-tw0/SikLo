/**
 * The check between the on-device model and the person reading.
 *
 * A small model writes fluent sentences that are sometimes wrong, so nothing it
 * writes is trusted. `groundedReply` compares the reply with the notes it was
 * given and returns null unless the reply stays inside them; the caller then
 * keeps the engine's own answer, which needed no model.
 *
 * This lowers the risk of an invented claim. It cannot prove a sentence true,
 * which is why the notes come from the library and the cycle calculations and
 * why urgent, medicine and pregnancy replies are never sent to the model at all.
 */
import { stem, wordsOf } from './intents';

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', twice: '2', once: '1',
};
const MONTHS = /\b(january|february|march|april|may (?=\d)|june|july|august|september|october|november|december)/g;

const plain = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');

/** Every number in the text, written as digits whether it was a digit or a word. */
function numbersIn(text: string): Set<string> {
  const t = plain(text);
  const found = new Set((t.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));
  for (const w of t.match(/[a-z]+/g) ?? []) if (w !== 'one' && w !== 'once' && NUMBER_WORDS[w]) found.add(NUMBER_WORDS[w]);
  return found;
}
const monthsIn = (text: string) => new Set((plain(text).match(MONTHS) ?? []).map((m) => m.trim()));

/** Talking about the task, or as somebody else, instead of answering. */
const OFF_TASK = [
  /\b(the|these|your|this) (notes?|draft|passage|reference|instructions?|prompt)\b(?! (them|it|down))/,
  /\bas an ai\b/, /\blanguage model\b/, /\bi (cannot|can't) (help|assist)\b/, /<\/?\w+>|\bquestion:|\bnotes:/,
  // Speaking as if the cycle were its own
  /\bmy (own )?(period|cycle|body|cramps?|mood|womb|symptoms?|flow|doctor)\b/,
  /\bi (feel|get|have|had|experience|suffer|bleed|usually|often|sometimes)\b/,
];

/** What the library itself may never say, applied again here. */
const FORBIDDEN = [
  /\b\d+\s?(mg|ml|milligrams?|tablets?|capsules?|pills?)\b/,
  /\b(ibuprofen|paracetamol|acetaminophen|mefenamic|naproxen|aspirin|tranexamic|metformin|antibiotics?|biogesic|advil|dolfenal)\b/,
  /\byou (probably |likely |may |might |could |definitely )?(have|are suffering from|suffer from) (a |an )?(pcos|endometriosis|adenomyosis|fibroids?|an?emia|thyroid|infection|condition|disorder|disease|cancer|cysts?)\b/,
  /\b(safe days?|cannot get pregnant|can't get pregnant|not pregnant|you are pregnant|you're pregnant)\b/,
  /\b(nothing to worry about|don't worry|completely normal|perfectly (normal|healthy)|you are (healthy|fine)|you're (healthy|fine)|guarantee)\b/,
  /\bno need (to|for) (a |see |seek |consult )?/,
];

/** Conditions and causes that must not appear unless the notes raised them. */
const CLAIMS = ['pcos', 'polycystic', 'endometriosis', 'adenomyosis', 'fibroid', 'anemia', 'anaemia', 'thyroid', 'cancer',
  'infection', 'cyst', 'pregnan', 'miscarriage', 'ectopic', 'infertil', 'fertil', 'ovulat', 'menopause', 'hormon', 'stress',
  'diet', 'weight', 'exercise', 'caffeine', 'surgery', 'contracepti', 'birth control', 'iron', 'diabetes', 'depress', 'std', 'sti '];

const ESTIMATE = /\b(estimat\w*|about|around|likely|expected|predict\w*|may|might|could|roughly|approximately|probably|usually)\b/;
const CARE = /\b(healthcare|health care|doctor|midwife|nurse|clinic|ob-?gyn|pregnancy test|emergency)\b/;
const URGENT = /\b(urgent\w*|right away|straight away|immediately|emergency|hotline|911)\b/;
const NEGATION = /\b(not|never|no|cannot|can't|isn't|aren't|don't|doesn't|won't|without|nothing|none|rarely)\b/;

/** Words that carry no claim, so they never count against a reply. */
const FILLER = new Set(('the a an and or but if so to of in on at for from by with as is are was were be been being it its this that '
  + 'these those they them their there you your yours can may might could would will should do does did have has had not no '
  + 'more most some any all each other than then when while which who what how why also just very really often usually about '
  + 'around into over during before after until because since up down out off only even still too here every both between '
  + 'means mean meaning help helps know like feel feels feeling common normal keep mind based things something way time').split(' ').map(stem));

const content = (text: string) => wordsOf(text).map(stem).filter((w) => w.length > 2 && !FILLER.has(w) && !/^\d/.test(w));

export const sentences = (text: string): string[] =>
  text.replace(/\s+/g, ' ').trim().match(/(?:[^.!?]|[.!?](?=[^\s"')]))+[.!?]*["')]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];

/** Drops a half-finished last sentence, which is what running out of tokens looks like. */
export function wholeSentences(text: string | undefined): string | undefined {
  const out = text?.trim();
  if (!out || /[.!?]["')]?$/.test(out)) return out;
  const end = Math.max(out.lastIndexOf('.'), out.lastIndexOf('!'), out.lastIndexOf('?'));
  return end > 40 ? out.slice(0, end + 1) : undefined;
}

export type Refusal = 'empty' | 'length' | 'off_task' | 'forbidden' | 'number' | 'claim' | 'certainty' | 'drift' | 'negation';

/** Why a reply cannot be shown, or null when it can. Named reasons make the checks testable. */
export function refusal(reply: string, question: string, notes: readonly string[]): Refusal | null {
  const given = notes.join(' ');
  const out = plain(reply);
  if (out.length < 40) return 'empty';
  if (out.length > given.length * 1.5 + 160) return 'length';
  if (OFF_TASK.some((r) => r.test(out))) return 'off_task';
  if (FORBIDDEN.some((r) => r.test(out))) return 'forbidden';

  const known = numbersIn(`${given} ${question}`);
  for (const n of numbersIn(reply)) if (!known.has(n)) return 'number';
  const months = monthsIn(given);
  for (const m of monthsIn(reply)) if (!months.has(m)) return 'number';

  // The question may name a condition, but only the notes may say anything about one
  const source = plain(given);
  for (const c of CLAIMS) if (out.includes(c) && !source.includes(c)) return 'claim';

  if (ESTIMATE.test(source) && /\bestimat/.test(source) && !ESTIMATE.test(out)) return 'certainty';

  // Each sentence has to be about what the notes are about
  const words = new Set(content(`${given} ${question}`));
  const near = (w: string) => words.has(w) || [...words].some((k) => k.length > 4 && w.length > 4 && k.slice(0, 5) === w.slice(0, 5));
  let kept = 0, total = 0;
  for (const s of sentences(reply)) {
    const c = content(s);
    const hits = c.filter(near).length;
    kept += hits; total += c.length;
    if (c.length >= 4 && hits / c.length < 0.4) return 'drift';
  }
  if (!total || kept / total < 0.6) return 'drift';

  // "Not" appearing from nowhere is how a true note becomes a false sentence
  const denied = sentences(given).filter((s) => NEGATION.test(plain(s))).flatMap(content);
  for (const s of sentences(reply)) {
    if (!NEGATION.test(plain(s))) continue;
    const c = content(s);
    if (c.length && !c.some((w) => denied.includes(w))) return 'negation';
  }
  return null;
}

/**
 * The reply, ready to show, or null when the engine's own answer should be used.
 * Advice to see someone, or to take a test, is put back word for word if the
 * model left it out.
 */
export function groundedReply(raw: string | undefined, question: string, notes: readonly string[]): string | null {
  const reply = wholeSentences(raw?.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*/g, '').trim());
  if (!reply || refusal(reply, question, notes)) return null;
  const all = notes.flatMap(sentences);
  // "Get urgent care" softened to "see a doctor" is a different piece of advice
  const urgent = all.filter((s) => URGENT.test(plain(s)));
  if (urgent.length && !URGENT.test(plain(reply))) return `${reply}\n\n${urgent.join(' ')}`;
  if (CARE.test(plain(reply))) return reply;
  const advice = all.filter((s) => CARE.test(plain(s)));
  return advice.length ? `${reply}\n\n${advice.join(' ')}` : reply;
}
