/**
 * The app lock's rules: checking the code, and longer waits after wrong ones.
 * The screen is in lockScreen.ts.
 *
 * The lock keeps people out of the app on an unlocked phone. It does not encrypt
 * the records. It is stored beside them in the app's preferences, never with them,
 * so a backup does not carry it and restoring one does not change it.
 */
import type { Durable } from './mirror';
import { fromHex, randomBytes, stretch, toHex } from './secret';

export const CODE_LENGTH = 6;
export const LOCK_KEY = 'siklo-lock';
/** Coming back sooner than this does not ask again. */
export const GRACE_MS = 60_000;
const ROUNDS = 200_000;

export interface Lock {
  v: 1;
  salt: string;
  hash: string;
  /** Fingerprint or face may open it too. */
  biometric: boolean;
  /** Wrong codes in a row, and when the next try is allowed. */
  wrong: number;
  until: number;
}

const FREE_TRIES = 5;
const WAITS = [30, 60, 5 * 60, 15 * 60, 60 * 60].map((s) => s * 1000);
/** How long to wait after this many wrong codes in a row. */
export const waitAfter = (wrong: number): number =>
  wrong < FREE_TRIES ? 0 : WAITS[Math.min(wrong - FREE_TRIES, WAITS.length - 1)];

export const isCode = (code: string): boolean => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);

/** True when the app was away long enough to ask again, or the clock was turned back. */
export const awayTooLong = (left: number, now: number): boolean => now - left >= GRACE_MS || now < left;

const save = (store: Durable, lock: Lock) => store.set(LOCK_KEY, JSON.stringify(lock));

/** The lock, or null when there is none. Throws when it cannot be read, so the app stays shut rather than opening. */
export async function readLock(store: Durable): Promise<Lock | null> {
  const raw = await store.get(LOCK_KEY);
  if (raw === null) return null;
  const l = JSON.parse(raw) as Partial<Lock> | null;
  if (l?.v !== 1 || !fromHex(l.salt) || !fromHex(l.hash) || typeof l.wrong !== 'number' || typeof l.until !== 'number') {
    throw new Error('The lock could not be read');
  }
  return l as Lock;
}

export async function setLock(store: Durable, code: string, biometric = false): Promise<void> {
  if (!isCode(code)) throw new Error('Not a code');
  const salt = randomBytes(16);
  const hash = toHex(await stretch(code, salt, ROUNDS));
  await save(store, { v: 1, salt: toHex(salt), hash, biometric, wrong: 0, until: 0 });
}

export const removeLock = (store: Durable): Promise<void> => store.remove(LOCK_KEY);

export async function setBiometric(store: Durable, biometric: boolean): Promise<void> {
  const lock = await readLock(store);
  if (lock) await save(store, { ...lock, biometric });
}

/** Milliseconds until the next try. */
export async function waitLeft(store: Durable, now = Date.now()): Promise<number> {
  const lock = await readLock(store);
  if (!lock || lock.until <= now) return 0;
  const most = waitAfter(lock.wrong);
  if (lock.until - now <= most) return lock.until - now;
  // The clock was turned back. Start this wait again rather than let it last for years
  await save(store, { ...lock, until: now + most });
  return most;
}

/**
 * Checks a code. The try is counted before the answer is known, so closing the
 * app at once does not give a free guess.
 */
export async function tryCode(store: Durable, code: string, now = Date.now()): Promise<{ ok: boolean; wait: number }> {
  const wait = await waitLeft(store, now);
  if (wait > 0) return { ok: false, wait };
  const lock = await readLock(store);
  if (!lock) return { ok: true, wait: 0 };
  const wrong = lock.wrong + 1;
  await save(store, { ...lock, wrong, until: now + waitAfter(wrong) });
  const ok = toHex(await stretch(code, fromHex(lock.salt)!, ROUNDS)) === lock.hash;
  if (ok) await clearWrong(store);
  return { ok, wait: ok ? 0 : waitAfter(wrong) };
}

/** After the right code, a fingerprint or a face. */
export async function clearWrong(store: Durable): Promise<void> {
  const lock = await readLock(store);
  if (lock && (lock.wrong || lock.until)) await save(store, { ...lock, wrong: 0, until: 0 });
}
