/**
 * Sharing a calendar with someone the person trusts.
 *
 * There is no server. The dates are encrypted into the link itself, after the "#",
 * which browsers never send to a website. The link opens only with a code that is told
 * separately, and the other device keeps the dates for KEEP_DAYS, then drops them.
 *
 * What goes in is a short list, chosen by the person sharing: the current period, the
 * estimated range for the next one and, only if they turn it on, the phase or the
 * fertile estimate. Symptoms, moods, notes, intercourse and past cycles never do.
 *
 * Whoever receives it sees "the estimate has passed", never "late": the person may have
 * recorded a period and simply not sent it, and nobody should have to explain a guess.
 *
 * Pure: storage is in shareStore.ts, the words in shareWords.ts. Checked in share.test.ts.
 */
import { addDays, diffDays, parseDate, toISO } from './cycle';
import { cycleDayOf, dateOfDay, type CycleView } from './cycleView';
import { fromHex, randomBytes, stretch, toHex, type Bytes } from './secret';
import type { Period } from './types';

export const SHARE_KEY = 'siklo-share';
export const RELATIONSHIPS = ['partner', 'parent', 'sibling', 'friend', 'other'] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/** How long the other device keeps a shared calendar after it was made. */
export const KEEP_DAYS = 45;
export const MAX_NAME = 30;

/** What the person sharing chose. */
export interface Choice {
  /** The name shown to the other person. */
  from: string;
  as: Relationship;
  phase: boolean;
  fertile: boolean;
  /** Whether it may be shown on the other person's Home Screen, where others can see it. */
  widget: boolean;
}

/** Everything the other person receives. */
export interface Shared {
  from: string;
  as: Relationship;
  made: string;                                   // ISO datetime
  /** First day of the current period, and how many days it lasts. */
  start: string;
  days: number;
  next: { from: string; likely: string; to: string } | null;
  /** How long a period usually lasts, for the days marked as expected. */
  usual: number;
  phase: boolean;
  fertile: { from: string; to: string } | null;
  widget: boolean;
}

export const tidyName = (raw: string): string => [...raw.replace(/[\s\p{C}]+/gu, ' ').trim()].slice(0, MAX_NAME).join('').trim();

export function buildShared(view: CycleView, choice: Choice, made = new Date().toISOString()): Shared {
  const f = choice.fertile && view.fertile;
  return {
    from: tidyName(choice.from), as: choice.as, made,
    start: view.cycleStart, days: view.periodDays,
    next: view.next && { from: view.next.from, likely: view.next.likely, to: view.next.to },
    usual: view.prediction.expected_duration ?? view.periodDays,
    phase: choice.phase,
    fertile: f ? { from: dateOfDay(view.cycleStart, f[0]), to: dateOfDay(view.cycleStart, f[1]) } : null,
    widget: choice.widget,
  };
}

/** Changes when what was sent no longer matches the records, so a new link is worth sending. */
export function fingerprint(view: CycleView, periods: readonly Period[], choice: Choice): string {
  const end = periods.find((p) => p.start_date === view.cycleStart && p.kind !== 'spotting')?.end_date ?? '';
  return [view.cycleStart, end, view.next?.from, view.next?.to, choice.fertile && view.fertile?.join('-')].join('|');
}

// ---------- The code ----------
/** No letters or numbers that are easy to mix up when read aloud. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
export function newCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const n = randomBytes(1)[0];
    if (n < 248) code += LETTERS[n % LETTERS.length];   // 248 = 8 x 31, so every letter is equally likely
  }
  return code;
}
export const showCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;
/** What someone typed, however they spaced it. Null when it cannot be a code. */
export function readCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH ? code : null;
}
export const newId = (): string => toHex(randomBytes(ID));

// ---------- The link ----------
export const SITE = 'https://siklo-ph.vercel.app/';
const MARK = '#share=';
const VERSION = 1, ID = 4, SALT = 16, NONCE = 12, HEAD = 1 + ID + SALT + NONCE;
const ROUNDS = 600_000;
const MOST = 4000;                                // characters; a real one is under 700

export type ShareProblem = 'not_share' | 'newer' | 'code' | 'expired';
export class ShareError extends Error {
  constructor(public readonly problem: ShareProblem) { super(problem); }
}

const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromText = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const aesKey = async (code: string, salt: Bytes, use: 'encrypt' | 'decrypt') =>
  crypto.subtle.importKey('raw', await stretch(code, salt, ROUNDS), 'AES-GCM', false, [use]);

/** `id` stays the same for one person, so a later link updates the calendar they already have. */
export async function makeLink(shared: Shared, id: string, code: string): Promise<string> {
  const salt = randomBytes(SALT), nonce = randomBytes(NONCE);
  const head = Uint8Array.from([VERSION, ...fromHex(id)!, ...salt, ...nonce]);
  const plain = new TextEncoder().encode(JSON.stringify(shared));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, await aesKey(code, salt, 'encrypt'), plain));
  return `${SITE}${MARK}${toText(Uint8Array.from([...head, ...sealed]))}`;
}

export interface Sealed { id: string; bytes: Bytes }

/** Finds the link in whatever was pasted, the whole message included. Needs no code. */
export function findLink(text: string): Sealed {
  const found = text.slice(0, MOST * 3).match(/#share=([A-Za-z0-9_-]+)/)?.[1];
  if (!found || found.length > MOST) throw new ShareError('not_share');
  let bytes: Bytes;
  try { bytes = fromText(found); } catch { throw new ShareError('not_share'); }
  if (bytes[0] < VERSION || bytes.length <= HEAD + 16) throw new ShareError('not_share');
  if (bytes[0] > VERSION) throw new ShareError('newer');
  return { id: toHex(bytes.subarray(1, 1 + ID)), bytes };
}

export async function openLink({ bytes }: Sealed, code: string, today: string): Promise<Shared> {
  const head = bytes.slice(0, HEAD), salt = bytes.slice(1 + ID, 1 + ID + SALT), nonce = bytes.slice(1 + ID + SALT, HEAD);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, await aesKey(code, salt, 'decrypt'), bytes.slice(HEAD));
  } catch {
    throw new ShareError('code');                 // or a link that lost its end on the way: the check cannot tell which
  }
  let s: unknown;
  try { s = JSON.parse(new TextDecoder().decode(plain)); } catch { throw new ShareError('not_share'); }
  if (!isShared(s)) throw new ShareError('not_share');
  if (expired(s, today)) throw new ShareError('expired');
  return s;
}

// ---------- Checking what came in ----------
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
};
const isDays = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 60;
const inOrder = (...dates: unknown[]) => dates.every((d, i) => isDate(d) && (i === 0 || (dates[i - 1] as string) <= d));

export function isShared(s: unknown): s is Shared {
  return isObject(s) && typeof s.from === 'string' && s.from !== '' && tidyName(s.from) === s.from &&
    (RELATIONSHIPS as readonly unknown[]).includes(s.as) && typeof s.made === 'string' && !Number.isNaN(Date.parse(s.made)) &&
    isDate(s.start) && isDays(s.days) && isDays(s.usual) && typeof s.phase === 'boolean' && typeof s.widget === 'boolean' &&
    (s.next === null || (isObject(s.next) && inOrder(s.start, s.next.from, s.next.likely, s.next.to) && diffDays(parseDate(s.start), parseDate(s.next.to as string)) <= 200)) &&
    (s.fertile === null || (isObject(s.fertile) && inOrder(s.start, s.fertile.from, s.fertile.to) && diffDays(parseDate(s.fertile.from as string), parseDate(s.fertile.to as string)) <= 30));
}

/** The last day the other device shows it. */
export const lastDay = (s: Shared): string => toISO(addDays(new Date(s.made), KEEP_DAYS));
export const expired = (s: Shared, today: string): boolean => today > lastDay(s);

// ---------- What a day means ----------
/**
 * 'now' is the estimated range itself. 'soon' is the week before it. 'passed' is after
 * it, when only a new link can say anything. 'unknown' is when there is no estimate.
 */
export type Stage = 'period' | 'between' | 'soon' | 'now' | 'passed' | 'unknown';
export const SOON_DAYS = 7;

export function stageOn(s: Shared, date: string): Stage {
  if (date >= s.start && cycleDayOf(s.start, date) <= s.days) return 'period';
  if (!s.next) return 'unknown';
  if (date > s.next.to) return 'passed';
  if (date >= s.next.from) return 'now';
  return diffDays(parseDate(date), parseDate(s.next.from)) <= SOON_DAYS ? 'soon' : 'between';
}

/** For the month grid: what is known or estimated about a date. */
export function markOn(s: Shared, date: string): 'period' | 'expected' | 'fertile' | null {
  if (date >= s.start && cycleDayOf(s.start, date) <= s.days) return 'period';
  if (s.next && date >= s.next.from) {
    const end = toISO(addDays(parseDate(s.next.likely), s.usual - 1));
    if (date <= (end > s.next.to ? end : s.next.to)) return 'expected';
  }
  return s.fertile && date >= s.fertile.from && date <= s.fertile.to ? 'fertile' : null;
}
