/**
 * The phone apps keep the records twice: in the web view's localStorage, which the
 * screens read, and in the app's own preferences.
 *
 * Android's web view writes localStorage to disk a few seconds late. An app closed
 * straight after a change would open with the old records: an entry lost, or deleted
 * records back again. Preferences are written at once, so at launch they win unless
 * localStorage is known to be newer. Each change gets a number, and the higher
 * number is the newer copy.
 */
export interface Fast { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export interface Durable { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }

const KEYS = ['siklo-profile', 'siklo-tracking', 'siklo-theme', 'siklo-reminders', 'siklo-share'] as const;
const CHANGE = 'siklo-change';

/** Call at the moment of a change, before the copy starts. */
export const markChange = (fast: Fast): void => fast.setItem(CHANGE, String(Number(fast.getItem(CHANGE) ?? 0) + 1));

/** Copies every record, and removes those that are gone. The number goes last, once the rest is in place. */
export async function copyOut(fast: Fast, durable: Durable): Promise<void> {
  const change = fast.getItem(CHANGE) ?? '0';
  for (const key of KEYS) {
    const value = fast.getItem(key);
    if (value === null) await durable.remove(key);
    else await durable.set(key, value);
  }
  await durable.set(CHANGE, change);
}

/** Before the first screen: puts localStorage right from the lasting copy. */
export async function copyIn(fast: Fast, durable: Durable): Promise<void> {
  const change = await durable.get(CHANGE);
  if (change === null) return;                                        // nothing copied yet
  if (Number(fast.getItem(CHANGE) ?? 0) > Number(change)) return;     // the last copy did not finish
  // Read everything first, so a failure half way changes nothing
  const values = [];
  for (const key of KEYS) values.push([key, await durable.get(key)] as const);
  for (const [key, value] of values) {
    if (value === null) fast.removeItem(key);
    else fast.setItem(key, value);
  }
  fast.setItem(CHANGE, change);
}
