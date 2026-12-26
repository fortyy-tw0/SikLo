/**
 * The phone apps' lasting copy of the records, in the app's own preferences
 * (see mirror.ts), and the queue that keeps it up to date.
 */
import { Preferences } from '@capacitor/preferences';
import { copyIn, copyOut, markChange, type Durable } from './mirror';
import { onSaved } from './saved';

export const durable: Durable = {
  get: async (key) => (await Preferences.get({ key })).value,
  set: (key, value) => Preferences.set({ key, value }),
  remove: (key) => Preferences.remove({ key }),
};

/** Run before the first screen, so what it shows is the latest saved. */
export const restore = (): Promise<void> => copyIn(localStorage, durable);

// One at a time and always from the latest state, so quick saves cannot land out of order
let last: Promise<boolean> = Promise.resolve(true);
const copy = () => { last = last.then(() => copyOut(localStorage, durable)).then(() => true, () => false); };

export function keepCopy(): void {
  onSaved(() => {
    try { markChange(localStorage); } catch { /* storage full or blocked: the screen already says so */ }
    copy();
  });
  copy();
}

/** Waits for the lasting copy. False when it could not be written. */
export const copied = (): Promise<boolean> => last;
