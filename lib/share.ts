/**
 * Sharing a calendar with someone the person trusts.
 *
 * One link for each person, which stays the same. The dates are locked on this device and
 * kept by a small online service (api/share/[id].js), so a change reaches the other person by
 * itself. The service cannot read them: the key needs the secret in the link, after the
 * "#", which browsers never send, and a code that is told separately.
 *
 * What goes in is a short list, chosen by the person sharing: the current period, the
 * estimated range for the next one and, only if they turn it on, the phase or the
 * fertile estimate. Symptoms, moods, notes, intercourse and past cycles never do.
 *
 * Whoever receives it never sees "late": the person may have recorded a period and be
 * offline, and nobody should have to explain a guess.
 *
 * Pure: storage is in shareStore.ts, sending in shareSync.ts, the words in shareWords.ts.
 * Checked in share.test.ts.
 */
import { addDays, diffDays, parseDate, toISO } from './cycle';
import { cycleDayOf, dateOfDay, type CycleView } from './cycleView';
import { fromHex, randomBytes, stretch, toHex, type Bytes } from './secret';

export const SHARE_KEY = 'siklo-share';
export const RELATIONSHIPS = ['partner', 'parent', 'sibling', 'friend', 'other'] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/** Without an update for this long, the service and the other device both forget a calendar. */
export const KEEP_DAYS = 90;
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

/** Changes when what the other person has no longer matches the records or the choices. */
export function fingerprint(view: CycleView, c: Choice): string {
  const { made: _, ...rest } = buildShared(view, c, '');
  return JSON.stringify(rest);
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

// ---------- The link ----------
export const SITE = 'https://siklo-ph.vercel.app/';
/** Set by build.mjs: the service's address in the phone apps, empty on the website, which has it at its own address. */
declare const SHARE_SERVICE: string;
const MARK = '#share=';
const VERSION = 1, ID = 16, SECRET = 16, NONCE = 12;
const ROUNDS = 600_000;

/** What the link holds, as hex. The id is the address at the service; the secret stays with the two people. */
export interface Link { id: string; secret: string }
export const newLink = (): Link => ({ id: toHex(randomBytes(ID)), secret: toHex(randomBytes(SECRET)) });
/** Lets only this device change or stop the calendar. The other person never gets it. */
export const newToken = (): string => toHex(randomBytes(32));
export const addressOf = (id: string): string => `${SHARE_SERVICE || location.origin}/api/share/${id}`;

export type ShareProblem = 'not_share' | 'newer' | 'code' | 'ended' | 'missing' | 'offline';
export class ShareError extends Error {
  constructor(public readonly problem: ShareProblem) { super(problem); }
}

const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromText = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const linkText = ({ id, secret }: Link): string =>
  (SHARE_SERVICE ? SITE : `${location.origin}/`) + MARK + toText(Uint8Array.from([VERSION, ...fromHex(id)!, ...fromHex(secret)!])).replace(/\+/g, '-').replace(/\//g, '_');

/** Finds the link in whatever was pasted, the whole message included. Needs no code. */
export function findLink(text: string): Link {
  const found = text.slice(0, 10_000).match(/#share=([A-Za-z0-9_-]+)/)?.[1];
  let bytes: Bytes;
  try { bytes = fromText((found ?? '').replace(/-/g, '+').replace(/_/g, '/')); } catch { throw new ShareError('not_share'); }
  if (bytes.length < 1 + ID + SECRET || bytes[0] < VERSION) throw new ShareError('not_share');
  if (bytes[0] > VERSION) throw new ShareError('newer');
  if (bytes.length !== 1 + ID + SECRET) throw new ShareError('not_share');
  return { id: toHex(bytes.subarray(1, 1 + ID)), secret: toHex(bytes.subarray(1 + ID)) };
}

/** The key both devices end up with, as hex. Slow on purpose, so it is made once and kept. */
export const makeKey = async ({ id, secret }: Link, code: string): Promise<string> =>
  toHex(await stretch(`${code}:${secret}`, fromHex(id)!, ROUNDS));

const aesKey = (key: string, use: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', fromHex(key)!, 'AES-GCM', false, [use]);

/** What travels: the calendar, and the widget's words for the days ahead (shareWords.ts). */
export interface Parcel { shared: Shared; plan: unknown }

/** The widgets open this too (PartnerWidget.java and PartnerWidget.swift): base64 of nonce, then text and tag. */
export async function lock(parcel: Parcel, id: string, key: string): Promise<string> {
  const nonce = randomBytes(NONCE);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: fromHex(id)! }, await aesKey(key, 'encrypt'), new TextEncoder().encode(JSON.stringify(parcel)));
  return toText(Uint8Array.from([...nonce, ...new Uint8Array(sealed)]));
}

export async function unlock(text: string, id: string, key: string): Promise<Shared> {
  let plain: ArrayBuffer;
  try {
    const bytes = fromText(text);
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, NONCE), additionalData: fromHex(id)! }, await aesKey(key, 'decrypt'), bytes.slice(NONCE));
  } catch {
    throw new ShareError('code');
  }
  const { shared } = JSON.parse(new TextDecoder().decode(plain)) as Partial<Parcel>;
  if (!isShared(shared)) throw new ShareError('newer');
  return shared;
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
 * it, when only newer dates can say anything. 'unknown' is when there is no estimate.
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
