/**
 * The steps for making and restoring a backup file, shared by the website and the
 * phone apps. The file itself is in backup.ts. How it leaves the device differs, so
 * protect.ts (phone apps) and webRecords.ts (website) each pass in their own way.
 */
import { BackupError, backupName, describeBackup, MIN_PASSWORD, MOST_BYTES, openBackup, readHead, sealBackup, type Backup, type BackupProblem } from './backup';
import { todayIso } from './dom';
import { isNative } from './native';
import { goTo } from './nav';
import { pillOn } from './pill';
import type { Bytes } from './secret';
import { bringBack, people } from './shareStore';
import { addSheet, closeSheet, confirmSheet, openSheet } from './sheet';
import { load, replaceAll } from './store';
import { toast } from './toast';
import { loadTracking } from './tracking';

const PROBLEM: Record<BackupProblem, string> = {
  not_backup: 'That is not a SikLo backup file.',
  newer: 'That backup is from a newer SikLo. Update the app first.',
  password: 'That password does not open this file. Check it and try again.',
  records: 'The records in that file could not be read. Nothing was changed.',
};

/** A sheet with a password form. `run` returns what went wrong, or null when done. */
function passwordSheet(o: { title: string; html: string; go: string; busy: string; twice: boolean; run(password: string, live: () => boolean): Promise<string | null> }): void {
  const field = (name: string, label: string) =>
    `<label class="pwlabel">${label}<input class="pwinput" type="password" name="${name}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>`;
  const el = addSheet(`<h3>${o.title}</h3><p class="sub">${o.html}</p><form novalidate>
      ${field('one', 'Password')}${o.twice ? field('two', 'Same password again') : ''}
      <label class="pwshow"><input type="checkbox"> Show password</label>
      <p class="thint bad" role="alert"></p>
      <button class="btn" type="submit">${o.go}</button><button class="btn ghost" type="button" data-no>Cancel</button></form>`, o.title);
  const form = el.querySelector('form')!, hint = el.querySelector('.thint')!, go = el.querySelector<HTMLButtonElement>('[type=submit]')!;
  let live = true;                                // false once the sheet is closed, so a slow step does not carry on
  const inputs = [...el.querySelectorAll<HTMLInputElement>('.pwinput')];
  el.querySelector('[type=checkbox]')!.addEventListener('change', (e) =>
    inputs.forEach((i) => { i.type = (e.target as HTMLInputElement).checked ? 'text' : 'password'; }));
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    const [one, two] = inputs.map((i) => i.value);
    hint.textContent = o.twice && one.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters. A few unrelated words work well.`
      : o.twice && one !== two ? 'Those two passwords are different.' : !one ? 'Enter the password.' : '';
    if (hint.textContent) return;
    go.disabled = true;
    go.textContent = o.busy;
    const problem = await o.run(one, () => live).catch(() => 'That did not work. Nothing was changed.');
    go.disabled = false;
    go.textContent = o.go;
    hint.textContent = problem ?? '';
  });
  openSheet(el, () => { live = false; inputs.forEach((i) => { i.value = ''; }); setTimeout(() => el.remove(), 300); });
}

export interface Saving {
  /** What happens to the file next, in a sentence or two. */
  where: string;
  go: string;
  /** Hands the file over. Returns what went wrong, or null when done. It closes the sheet itself. */
  save(name: string, file: Bytes): Promise<string | null>;
}

export function backUpWith({ where, go, save }: Saving): void {
  passwordSheet({
    title: 'Back up your records',
    html: `This makes one encrypted file with your setup answers, period dates, daily logs, and pill and test reminders. ${where}<br><br>You need this password to restore it. SikLo does not keep it and cannot recover it.`,
    go, busy: 'Encrypting\u2026', twice: true,
    run: async (password, live) => {
      const profile = load();
      if (!profile) return 'There is nothing to back up yet.';
      const file = await sealBackup({ profile, tracking: { ...loadTracking() }, sharing: people() }, password);
      return live() ? save(backupName(todayIso()), file) : null;
    },
  });
}

/** Waits for any second copy of the records. False when it could not be written. */
type Settled = () => Promise<boolean>;

/** From Profile, or from the first screen on a new phone. Call it straight from the tap, or iPhone opens nothing. */
export function restoreWith(settled: Settled): void {
  const pick = document.createElement('input');
  pick.type = 'file';
  pick.hidden = true;
  document.body.append(pick);                     // iPhone drops a picker that is not on the page
  pick.addEventListener('cancel', () => pick.remove());
  pick.addEventListener('change', async () => {
    const f = pick.files?.[0];
    pick.remove();
    if (!f) return;
    try {
      if (f.size > MOST_BYTES) throw new BackupError('not_backup');
      const file: Bytes = new Uint8Array(await f.arrayBuffer());
      readHead(file);
      askPassword(file, settled);
    } catch (e) {
      toast(e instanceof BackupError ? PROBLEM[e.problem] : 'That file could not be opened.', 4000);
    }
  });
  pick.click();
}

function askPassword(file: Bytes, settled: Settled): void {
  passwordSheet({
    title: 'Open your backup', html: 'Enter the password you chose when you made it.',
    go: 'Open', busy: 'Opening\u2026', twice: false,
    run: async (password, live) => {
      let b: Backup;
      try { b = await openBackup(file, password); } catch (e) { return PROBLEM[e instanceof BackupError ? e.problem : 'records']; }
      if (!live()) return null;
      closeSheet();
      await putBack(b, settled);
      return null;
    },
  });
}

async function putBack(b: Backup, settled: Settled): Promise<void> {
  const made = new Date(b.made).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const now = load();
  const yes = await confirmSheet({
    title: 'Restore this backup?',
    body: `Made on ${made}, with ${describeBackup(b)}.${now ? ' It replaces everything in SikLo now. Anything you recorded since then is lost.' : ''}`,
    yes: now ? 'Replace my records' : 'Restore', no: 'Cancel', calm: !now,
  });
  if (!yes) return;
  if (!replaceAll(b.profile, b.tracking)) { toast('There was not enough space. Nothing was changed.', 4000); return; }
  bringBack(b.sharing);
  const kept = await settled();
  // On a new phone nobody has been asked about notifications yet
  const { pill, tests } = loadTracking();
  if (isNative()) void import('./nativeReminders').then(async (r) => { if (pillOn(pill) || tests.some((t) => !t.done)) await r.allowed(); await r.refresh(); });
  goTo('home', 'forward');
  toast(kept ? 'Your records are restored' : 'Restored, but this phone could not keep a second copy', kept ? 2500 : 5000);
}
