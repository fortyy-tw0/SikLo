/**
 * The backup file. The person makes it, chooses where it goes and picks its password.
 * SikLo keeps no copy of the file or the password, so a lost password cannot be recovered.
 *
 * Layout, the same as the earlier .siklobackup files: one line of JSON saying how it
 * was made, then the records encrypted with AES-256-GCM. That line is covered by the
 * encryption's own check, so a changed file is refused rather than half read.
 * Version 1 came from an earlier design with other records inside, and is not read.
 */
import { fromHex, randomBytes, stretch, toHex, type Bytes } from './secret';
import type { SavedProfile } from './types';

const MAGIC = 'SIKLOBACKUP';
const VERSION = 2;
const ROUNDS = 600_000;
const MOST_ROUNDS = 5_000_000;                    // a file asking for more would only freeze the phone
export const MOST_BYTES = 50_000_000;
export const MIN_PASSWORD = 8;

/** What goes in: the setup answers with period dates, the daily logs, and who the calendar is shared with (checked in shareStore.ts). */
export interface Records { profile: SavedProfile; tracking: Record<string, unknown> | null; sharing?: unknown }
export interface Backup extends Records { made: string }

export type BackupProblem = 'not_backup' | 'newer' | 'password' | 'records';
export class BackupError extends Error {
  constructor(public readonly problem: BackupProblem) { super(problem); }
}

export const backupName = (today: string): string => `siklo-${today}.siklobackup`;

const aesKey = async (password: string, salt: Bytes, rounds: number, use: 'encrypt' | 'decrypt') =>
  crypto.subtle.importKey('raw', await stretch(password, salt, rounds), 'AES-GCM', false, [use]);

export async function sealBackup(records: Records, password: string, made = new Date().toISOString(), rounds = ROUNDS): Promise<Bytes> {
  // Never hand over a file that restoring would refuse
  if (!isBackup(JSON.parse(JSON.stringify({ made, ...records })))) throw new BackupError('records');
  return seal({ made, ...records }, password, rounds);
}

/** The encryption itself, whatever is inside. */
export async function seal(contents: unknown, password: string, rounds: number): Promise<Bytes> {
  const salt = randomBytes(16), nonce = randomBytes(12);
  const head = new TextEncoder().encode(`${JSON.stringify({
    magic: MAGIC, version: VERSION, kdf: 'pbkdf2-sha256', rounds, salt: toHex(salt), nonce: toHex(nonce),
  })}\n`);
  const plain = new TextEncoder().encode(JSON.stringify(contents));
  const key = await aesKey(password, salt, rounds, 'encrypt');
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, key, plain));
  const file = new Uint8Array(head.length + sealed.length);
  file.set(head);
  file.set(sealed, head.length);
  return file;
}

interface Head { head: Bytes; sealed: Bytes; salt: Bytes; nonce: Bytes; rounds: number }

/** Reads the first line. Needs no password, so a wrong file is refused before asking for one. */
export function readHead(file: Bytes): Head {
  const end = file.subarray(0, 2000).indexOf(10);
  let h: Record<string, unknown> | null = null;
  try { h = JSON.parse(new TextDecoder().decode(file.subarray(0, Math.max(0, end)))) as Record<string, unknown> | null; } catch { /* below */ }
  if (!h || h.magic !== MAGIC) throw new BackupError('not_backup');
  if (typeof h.version === 'number' && h.version > VERSION) throw new BackupError('newer');
  const salt = fromHex(h.salt), nonce = fromHex(h.nonce), rounds = h.rounds;
  if (h.version !== VERSION || h.kdf !== 'pbkdf2-sha256' || !salt || nonce?.length !== 12 ||
    typeof rounds !== 'number' || !Number.isInteger(rounds) || rounds < 1 || rounds > MOST_ROUNDS) throw new BackupError('not_backup');
  return { head: file.slice(0, end + 1), sealed: file.slice(end + 1), salt, nonce, rounds };
}

export async function openBackup(file: Bytes, password: string): Promise<Backup> {
  const { head, sealed, salt, nonce, rounds } = readHead(file);
  const key = await aesKey(password, salt, rounds, 'decrypt');
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, key, sealed);
  } catch {
    throw new BackupError('password');           // or a damaged file: the check cannot tell which
  }
  let b: unknown;
  try { b = JSON.parse(new TextDecoder().decode(plain)); } catch { throw new BackupError('records'); }
  if (!isBackup(b)) throw new BackupError('records');
  return b;
}

// ---------- Checking what is inside, before it replaces anything ----------
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
};
const byDate = (v: unknown) => v === undefined || (isObject(v) && Object.entries(v).every(([d, e]) => isDate(d) && isObject(e)));

function isBackup(b: unknown): b is Backup {
  if (!isObject(b) || typeof b.made !== 'string' || Number.isNaN(Date.parse(b.made))) return false;
  const p = b.profile, t = b.tracking;
  return isObject(p) && p.version === 1 && typeof p.saved_at === 'string' && isObject(p.profile) && Array.isArray(p.periods) &&
    p.periods.every((x) => isObject(x) && isDate(x.start_date) && (x.end_date === null || isDate(x.end_date))) &&
    // Days in the older layout, one list per day, are still read by tracking.ts
    (t === null || (isObject(t) && byDate(t.entries) && byDate(t.intimacy) && (t.logs === undefined || isObject(t.logs))));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "3 period dates and 12 days of logs" */
export function describeBackup(b: Records): string {
  const t = b.tracking ?? {};
  const days = new Set([t.entries, t.intimacy, t.logs].flatMap((x) => (isObject(x) ? Object.keys(x) : [])));
  return `${plural(b.profile.periods.length, 'period date')} and ${plural(days.size, 'day')} of logs`;
}

/** The phone's save window takes text, not bytes. In pieces, because one call cannot take a long list. */
export function toBase64(b: Bytes): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
