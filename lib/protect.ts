/**
 * App lock, backup and restore in the Android and iPhone apps. Loaded only there.
 *
 * The rules are in lock.ts and backup.ts, where they can be tested without a phone.
 * What only the phone can do (fingerprint or face, the save window, hiding the app
 * in the list of recent apps) is in ProtectPlugin.java and ProtectPlugin.swift.
 */
import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import { BackupError, backupName, describeBackup, MIN_PASSWORD, MOST_BYTES, openBackup, readHead, sealBackup, toBase64, type Backup, type BackupProblem } from './backup';
import { byId, todayIso } from './dom';
import { awayTooLong, clearWrong, readLock, removeLock, setBiometric, setLock, tryCode, waitLeft } from './lock';
import { cancelPad, hideWhileAway, openPad, padOpen, type Pad } from './lockScreen';
import { goTo } from './nav';
import { copied, durable } from './nativeStore';
import { redirect } from './router';
import type { Bytes } from './secret';
import { addSheet, closeSheet, confirmSheet, openSheet } from './sheet';
import { load, replaceAll, wipe } from './store';
import { toast } from './toast';
import { loadTracking } from './tracking';

const Phone = registerPlugin<{
  /** What this phone can use, such as "Face ID", or null. */
  biometry(): Promise<{ name: string | null }>;
  confirm(options: { reason: string }): Promise<{ ok: boolean }>;
  /** Keeps the app's contents out of the list of recent apps. */
  hide(options: { on: boolean }): Promise<void>;
  /** The phone's own save window. `saved` is false when it was closed without saving. */
  saveFile(options: { name: string; data: string }): Promise<{ saved: boolean }>;
}>('Protect');

const biometry = () => Phone.biometry().then((b) => b.name, () => null);
const confirmPerson = (reason: string) => Phone.confirm({ reason }).then((r) => r.ok, () => false);

// ---------- Lock ----------
/** Whether a lock is set, known without asking the phone, because coming back must hide the records at once. */
let locked = false;
const setLocked = (on: boolean) => { locked = on; void Phone.hide({ on }).catch(() => undefined); };

/** Before the first screen. */
export async function guard(): Promise<void> {
  const lock = await readLock(durable).catch(() => 'unreadable' as const);
  setLocked(lock !== null);
  if (locked) await unlock();
}

/** Asks again after a minute in the background. */
export function watchAway(): void {
  let left: number | null = null;
  void App.addListener('appStateChange', ({ isActive }) => {
    if (!locked) { left = null; return; }
    if (!isActive) { left ??= Date.now(); hideWhileAway(true); return; }
    if (left !== null && awayTooLong(left, Date.now()) && !unlocking) {
      cancelPad();                                // half way through changing the code: start again
      void unlock();
    }
    left = null;
    hideWhileAway(false);
  });
}

/** What the Android back button should do about the keypad. */
export const backOnLock = (): 'none' | 'closed' | 'stays' => (!padOpen() ? 'none' : cancelPad() ? 'closed' : 'stays');

let unlocking = false;
const TITLE = 'Enter your SikLo code';

/** Covers the app until the code, a fingerprint or a face opens it, or everything is erased. */
function unlock(): Promise<void> {
  unlocking = true;
  return new Promise((resolve) => {
    let pad: Pad;
    const done = () => { unlocking = false; pad.close(); resolve(); };
    const start = async (lock: Awaited<ReturnType<typeof readLock>>, readable: boolean) => {
      const name = lock?.biometric ? await biometry() : null;
      const useBiometric = async () => {
        if (!await confirmPerson('Open SikLo') || !unlocking) return;
        await clearWrong(durable).catch(() => undefined);
        done();
      };
      const ready = async () => {
        if (!readable) { pad.say('SikLo could not read its lock', 'Close the app and open it again.', true); return; }
        const wait = await waitLeft(durable).catch(() => 0);
        if (wait > 0) pad.wait(wait, () => void ready());
        else pad.say(TITLE, 'Your records are locked.');
      };
      const forgot = () => pad.ask({
        title: 'Forgot your code?',
        text: 'SikLo cannot recover it. You can erase everything here and start again. If you made a backup file, you can restore it afterwards with its password.',
        yes: 'Erase everything', no: 'Keep trying',
        onYes: () => void erase(), onNo: () => void ready(),
      });
      const erase = async () => {
        wipe();
        if (!await copied() || !await removeLock(durable).then(() => true, () => false)) {
          pad.say('That did not finish', 'Close the app, open it again and try once more.', true);
          return;
        }
        setLocked(false);
        done();
        if (document.querySelector('[data-screen]')) redirect('index');   // otherwise the app is still opening, and starts there
      };
      pad = openPad({
        title: TITLE, text: '',
        link: { label: 'Forgot your code?', run: forgot },
        biometric: name ? { name, run: () => void useBiometric() } : null,
        onCode: async (code) => {
          if (!readable) return;
          const r = await tryCode(durable, code).catch(() => null);
          if (!r) pad.say('That could not be checked', 'Close the app and open it again.', true);
          else if (r.ok) done();
          else if (r.wait) pad.wait(r.wait, () => void ready());
          else pad.say(TITLE, 'That is not the code. Try again.', true);
        },
      });
      await ready();
      if (name) void useBiometric();
    };
    // Covered from the first moment, before the phone has answered
    pad = openPad({ title: TITLE, text: '', link: { label: '', run: () => undefined }, onCode: async () => undefined });
    readLock(durable).then((lock) => start(lock, true), () => start(null, false));
  });
}

/** The current code, before changing or removing the lock. */
function checkCode(title: string): Promise<boolean> {
  return new Promise((resolve) => {
    const end = (ok: boolean) => { pad.close(); resolve(ok); };
    const ready = () => pad.say(title, 'Enter your current code.');
    const pad = openPad({
      title, text: 'Enter your current code.',
      link: { label: 'Cancel', run: () => end(false) }, onCancel: () => end(false),
      onCode: async (code) => {
        const r = await tryCode(durable, code).catch(() => null);
        if (r?.ok) end(true);
        else if (r?.wait) pad.wait(r.wait, ready);
        else pad.say(title, 'That is not the code. Try again.', true);
      },
    });
    void waitLeft(durable).then((ms) => { if (ms > 0) pad.wait(ms, ready); }, () => undefined);
  });
}

/** A new code, typed twice. Null when cancelled. */
function newCode(): Promise<string | null> {
  return new Promise((resolve) => {
    const end = (code: string | null) => { pad.close(); resolve(code); };
    let first: string | null = null;
    const pad = openPad({
      title: 'Choose a code', text: 'Six numbers, different from your phone\u2019s passcode.',
      link: { label: 'Cancel', run: () => end(null) }, onCancel: () => end(null),
      onCode: async (code) => {
        if (first === null) { first = code; pad.say('Type it again', 'SikLo cannot recover this code, so make sure you will remember it.'); return; }
        if (code === first) { end(code); return; }
        first = null;
        pad.say('Choose a code', 'Those two did not match. Start again.', true);
      },
    });
  });
}

/** After "Delete my data": with no records there is nothing left to lock. */
export async function unprotect(): Promise<void> {
  if (!await copied()) return;
  await removeLock(durable);
  setLocked(false);
}

// ---------- Backup ----------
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

function backUp(): void {
  passwordSheet({
    title: 'Back up your records',
    html: 'This makes one encrypted file with your setup answers, period dates and daily logs. Next you choose where to save it. To survive a lost phone, it has to be kept somewhere else.<br><br>You need this password to restore it. SikLo does not keep it and cannot recover it.',
    go: 'Choose where to save', busy: 'Encrypting\u2026', twice: true,
    run: async (password, live) => {
      const profile = load();
      if (!profile) return 'There is nothing to back up yet.';
      const file = await sealBackup({ profile, tracking: { ...loadTracking() } }, password);
      if (!live()) return null;
      const r = await Phone.saveFile({ name: backupName(todayIso()), data: toBase64(file) }).catch(() => null);
      if (!r) return 'The file could not be saved there. Try another place.';
      if (!r.saved) return 'Not saved. Choose a place to finish.';
      closeSheet();
      toast('Backup saved');
      return null;
    },
  });
}

/** From Profile, or from the first screen on a new phone. Call it straight from the tap, or iPhone opens nothing. */
export function restoreBackup(): void {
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
      askPassword(file);
    } catch (e) {
      toast(e instanceof BackupError ? PROBLEM[e.problem] : 'That file could not be opened.', 4000);
    }
  });
  pick.click();
}

function askPassword(file: Bytes): void {
  passwordSheet({
    title: 'Open your backup', html: 'Enter the password you chose when you made it.',
    go: 'Open', busy: 'Opening\u2026', twice: false,
    run: async (password, live) => {
      let b: Backup;
      try { b = await openBackup(file, password); } catch (e) { return PROBLEM[e instanceof BackupError ? e.problem : 'records']; }
      if (!live()) return null;
      closeSheet();
      await putBack(b);
      return null;
    },
  });
}

async function putBack(b: Backup): Promise<void> {
  const made = new Date(b.made).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const now = load();
  const yes = await confirmSheet({
    title: 'Restore this backup?',
    body: `Made on ${made}, with ${describeBackup(b)}.${now ? ' It replaces everything in SikLo now. Anything you recorded since then is lost.' : ''}`,
    yes: now ? 'Replace my records' : 'Restore', no: 'Cancel', calm: !now,
  });
  if (!yes) return;
  if (!replaceAll(b.profile, b.tracking)) { toast('There was not enough space. Nothing was changed.', 4000); return; }
  const kept = await copied();
  goTo('home', 'forward');
  toast(kept ? 'Your records are restored' : 'Restored, but this phone could not keep a second copy', kept ? 2500 : 5000);
}

// ---------- Profile ----------
/** Fills Profile's "Lock and backup" section. */
export async function mountProtection(signal: AbortSignal): Promise<void> {
  const render = async () => {
    const [lock, name] = await Promise.all([readLock(durable).catch(() => null), biometry()]);
    if (signal.aborted) return;
    byId('lockState').textContent = lock ? 'On' : 'Off';
    byId('codeBtn').hidden = !lock;
    byId('bioBtn').hidden = !lock || !name;
    byId('bioName').textContent = name ?? '';
    byId('bioState').textContent = lock?.biometric ? 'On' : 'Off';
    byId('lockNote').textContent = lock
      ? 'SikLo asks for your code when it opens and after a minute away. The lock does not encrypt your records on this phone, so keep the phone\u2019s own screen lock on too.'
      : 'The app lock is off, so anyone who can unlock this phone can open SikLo.';
  };
  const allowBiometric = async (name: string): Promise<boolean> => {
    const yes = await confirmSheet({
      title: `Use ${name} too?`, yes: `Use ${name}`, no: 'Only my code', calm: true,
      body: 'Anyone whose fingerprint or face is set up on this phone could then open SikLo. Your code keeps working.',
    });
    if (!yes) return false;
    if (await confirmPerson('Turn this on for SikLo')) { await setBiometric(durable, true); return true; }
    toast('Not turned on');
    return false;
  };
  if (signal.aborted) return;
  const failed = () => toast('That could not be saved. Try again.', 4000);

  byId('protect').hidden = false;
  byId('lockBtn').addEventListener('click', async () => {
    try {
      if (locked) {
        if (!await checkCode('Turn off the app lock')) return;
        await removeLock(durable);
        setLocked(false);
        toast('App lock is off');
      } else {
        const code = await newCode();
        if (!code) return;
        await setLock(durable, code);
        setLocked(true);
        toast('App lock is on');
        await render();
        const name = await biometry();
        if (name && !signal.aborted) await allowBiometric(name);
        await render();
        if (!signal.aborted && await confirmSheet({
          title: 'Make a backup too?', yes: 'Back up now', no: 'Not now', calm: true,
          body: 'If you forget your code, the only way back in is to erase SikLo. A backup file lets you put your records back afterwards.',
        })) backUp();
      }
    } catch { failed(); }
    await render();
  });
  byId('codeBtn').addEventListener('click', async () => {
    try {
      if (!await checkCode('Change your code')) return;
      const code = await newCode();
      if (!code) return;
      await setLock(durable, code, (await readLock(durable))?.biometric);
      toast('Code changed');
    } catch { failed(); }
  });
  byId('bioBtn').addEventListener('click', async () => {
    try {
      const lock = await readLock(durable);
      const name = await biometry();
      if (!lock || !name) return;
      if (lock.biometric) await setBiometric(durable, false);
      else await allowBiometric(name);
    } catch { failed(); }
    await render();
  });
  byId('backupBtn').addEventListener('click', backUp);
  byId('restoreBtn').addEventListener('click', restoreBackup);
  await render();
}
