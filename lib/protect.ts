/**
 * App lock, backup and restore in the Android and iPhone apps. Loaded only there.
 *
 * The rules are in lock.ts and backup.ts, where they can be tested without a phone.
 * What only the phone can do (fingerprint or face, the save window, hiding the app
 * in the list of recent apps) is in ProtectPlugin.java and ProtectPlugin.swift.
 */
import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import { toBase64 } from './backup';
import { backUpWith, restoreWith } from './backupSheets';
import { byId } from './dom';
import { awayTooLong, clearWrong, readLock, removeLock, setBiometric, setLock, tryCode, waitLeft } from './lock';
import { cancelPad, hideWhileAway, openPad, padOpen, type Pad } from './lockScreen';
import { copied, durable } from './nativeStore';
import { redirect } from './router';
import { closeSheet, confirmSheet } from './sheet';
import { wipe } from './store';
import { toast } from './toast';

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
/** The phone's own save window. The steps before it are the website's too (backupSheets.ts). */
const backUp = () => backUpWith({
  where: 'Next you choose where to save it. To survive a lost phone, it has to be kept somewhere else.',
  go: 'Choose where to save',
  async save(name, file) {
    const r = await Phone.saveFile({ name, data: toBase64(file) }).catch(() => null);
    if (!r) return 'The file could not be saved there. Try another place.';
    if (!r.saved) return 'Not saved. Choose a place to finish.';
    closeSheet();
    toast('Backup saved');
    return null;
  },
});
/** Call it straight from the tap, or iPhone opens nothing. */
export const restoreBackup = () => restoreWith(copied);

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
    byId('lockNote').hidden = false;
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
