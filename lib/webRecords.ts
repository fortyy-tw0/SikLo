/**
 * Keeping records safe on the website. The phone apps keep their own lasting copy
 * (nativeStore.ts), so this is loaded only in a browser.
 *
 *  - Asks the browser not to clear SikLo's storage when it tidies up.
 *  - Safari deletes a website's storage after seven days of Safari use without a visit
 *    (webkit.org/blog/10218). A site opened from the Home Screen is not affected, so on
 *    an iPhone or iPad SikLo shows how to add it. That copy has its own empty storage:
 *    records already made in Safari have to be carried over with a backup file.
 *  - Backup and restore with the same encrypted file as the phone apps.
 */
import { here, isIos, mayExpire } from './browser';
import { backUpWith, restoreWith } from './backupSheets';
import type { Bytes } from './secret';
import { onSaved } from './saved';
import { addSheet, closeSheet, openSheet } from './sheet';
import { load } from './store';
import { toast } from './toast';

const SEEN_KEY = 'siklo-home-screen-steps';
const kept = async (): Promise<boolean> => (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
const askToKeep = () => { void navigator.storage?.persist?.().catch(() => false); };

export function start(): void {
  // Firefox shows a question for this, so there it waits until something has been saved
  if (load() && !/Firefox/.test(navigator.userAgent)) askToKeep();
  let asked = false;
  onSaved(() => { if (!asked && load()) { asked = true; askToKeep(); } });
}

/** The records are at risk here, and adding to the Home Screen would help. */
export const shouldMove = async (): Promise<boolean> => mayExpire(here()) && isIos(here()) && !await kept();

export function showHomeScreenSteps(): void {
  const mine = load() !== null;
  const steps = [
    ...(mine ? ['In Profile, tap <b>Back up records</b> and save the file.'] : []),
    'Tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>.',
    mine ? 'Open SikLo from the Home Screen and tap <b>Restore a backup</b>.' : 'Open SikLo from the Home Screen and set it up there.',
  ];
  const el = addSheet(`<h3>Keep your records on this ${/iPad|Macintosh/.test(navigator.userAgent) ? 'iPad' : 'iPhone'}</h3>
    <p class="sub">Safari deletes what a website saved if you use Safari for seven days without opening that website. SikLo on your Home Screen is not affected.</p>
    <ol class="steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    <p class="thint">${mine ? 'The Home Screen copy starts empty, which is why the backup comes first. ' : ''}If you opened this inside Messenger, Instagram or another app, open it in Safari first.</p>
    <button class="btn" type="button">Got it</button>`, 'Keep your records');
  el.querySelector('.btn')!.addEventListener('click', closeSheet);
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked: it is offered again */ }
  openSheet(el, () => setTimeout(() => el.remove(), 300));
}
/** Today offers the steps until they have been read once; Profile always has them. */
export const seenSteps = (): boolean => { try { return localStorage.getItem(SEEN_KEY) !== null; } catch { return false; } };

// ---------- Backup ----------
/**
 * Encrypting takes a moment, and a browser only hands over a file straight after a
 * tap, so the file gets its own button once it is ready.
 */
async function handOver(name: string, bytes: Bytes): Promise<null> {
  const file = new File([bytes], name, { type: 'application/octet-stream' });
  const share = isIos(here()) && navigator.canShare?.({ files: [file] });
  const el = addSheet(`<h3>Your backup file is ready</h3>
    <p class="sub">${share ? 'Choose <b>Save to Files</b>, or send it to yourself.' : 'It goes to your downloads.'} Keep a copy somewhere other than this device, in case the device is lost.</p>
    <button class="btn" type="button" data-save>${share ? 'Save the file' : 'Download the file'}</button><button class="btn ghost" type="button" data-no>Done</button>`, 'Your backup file is ready');
  const url = URL.createObjectURL(file);
  el.querySelector('[data-save]')!.addEventListener('click', async () => {
    if (share) {
      try { await navigator.share({ files: [file] }); } catch { return; }   // closed without choosing: the button is still there
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
    }
    // A browser does not say whether the file was kept, so neither does SikLo
    toast('Check that you can find the file before you rely on it', 4500);
  });
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  openSheet(el, () => setTimeout(() => { URL.revokeObjectURL(url); el.remove(); }, 60_000));
  return null;
}

export const backUp = (): void => backUpWith({
  where: 'You can restore it here, in another browser, or in the SikLo phone app.', go: 'Make the file', save: handOver,
});
/** Call it straight from the tap, or an iPhone opens nothing. */
export const restoreBackup = (): void => restoreWith(() => Promise.resolve(true));
