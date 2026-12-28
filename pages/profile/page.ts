// Profile: saved periods, setup answers, appearance, the optional language model,
// what is and is not private, and deleting everything from this device.
import { diffDays, parseDate } from '@lib/cycle';
import { byId, esc } from '@lib/dom';
import { ASSISTANT } from '@lib/features';
import {
  cancelSaving, deviceCanRunModel, findSavedModel, FULL_AI, MODEL, modelStatus, removeModel, saveFromFile, saveFromInternet,
  type SaveProblem, type SaveResult,
} from '@lib/localModel';
import { isNative, platform } from '@lib/native';
import { goTo } from '@lib/nav';
import { redirect } from '@lib/router';
import { mountPeople } from '@lib/shareSheets';
import { received } from '@lib/shareStore';
import { addSheet, closeSheet, confirmSheet, openSheet } from '@lib/sheet';
import { load, savedName, wipe } from '@lib/store';
import { mountTabbar } from '@lib/tabbar';
import { getTheme, switchTheme } from '@lib/theme';
import { toast } from '@lib/toast';

const SHOWN = 5;
const SIZE = `${(MODEL.bytes / 1e9).toFixed(1)} GB`;
const PROBLEM: Record<SaveProblem, string> = {
  wrong_file: `That is not the file SikLo was tested with. It should be ${MODEL.file}, ${MODEL.bytes.toLocaleString('en-US')} bytes.`,
  no_space: `There is not enough free space. The model needs about ${SIZE}.`,
  offline: 'No connection. Your answers still work without it.',
  cancelled: 'Stopped. Nothing was kept.',
  failed: 'That did not finish, and nothing was kept. Your answers still work without it.',
};

/** Called by the router each time this screen is shown. */
export default function mount(signal: AbortSignal): void {
  const saved = load();
  if (!saved) { redirect('index'); return; }   // nothing saved yet: start setup
  mountTabbar(byId('tabbar'));

  const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (savedName()) byId('who').textContent = savedName();

  // ---------- Periods ----------
  const hist = [...saved.periods].sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  const showHist = (all: boolean) => {
    byId('hist').innerHTML = hist.length
      ? hist.slice(0, all ? undefined : SHOWN).map((p) => {
        const len = p.end_date ? plural(diffDays(parseDate(p.start_date), parseDate(p.end_date)) + 1, 'day') : 'End not recorded';
        return `<li><span><i></i>${fmt(p.start_date)}</span><em>${len}</em></li>`;
      }).join('')
      : '<li class="empty">No dates yet.</li>';
    byId('moreHist').hidden = all || hist.length <= SHOWN;
    byId('moreHist').textContent = `Show all ${hist.length}`;
  };
  showHist(false);
  byId('moreHist').addEventListener('click', () => showHist(true));

  byId('saved').textContent =
    `Setup saved on ${new Date(saved.saved_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`;
  byId('editDates').addEventListener('click', () => goTo('dates', 'forward'));
  byId('editSetup').addEventListener('click', () => goTo('name', 'forward'));

  // ---------- Sharing ----------
  mountPeople(byId('people'), signal);
  const theirs = received();
  if (theirs.length) {
    byId('sharedTitle').textContent = 'Shared with me';
    byId('sharedSmall').textContent = theirs.map((r) => r.shared.from).join(', ');
  }
  byId('sharedBtn').addEventListener('click', () => goTo('shared', 'forward'));

  // ---------- Lock (phone apps) and backup ----------
  if (isNative()) {
    void import('@lib/protect').then((p) => p.mountProtection(signal));
    void import('@lib/nativeReminders').then((r) => { if (!signal.aborted) r.mountReminders(signal); });
    byId('backupNote').textContent = 'SikLo makes no backup by itself. Without a backup file, removing the app, clearing its data or losing this phone loses your records.';
  }
  if (!isNative()) {
    void import('@lib/webRecords').then(async (w) => {
      if (signal.aborted) return;
      byId('protectTitle').textContent = 'Backup';
      byId('lockBtn').hidden = true;
      byId('protect').hidden = false;
      byId('backupBtn').addEventListener('click', w.backUp);
      byId('restoreBtn').addEventListener('click', w.restoreBackup);
      if (await w.shouldMove() && !signal.aborted) {
        byId('moveBtn').hidden = false;
        byId('moveBtn').addEventListener('click', w.showHomeScreenSteps);
      }
    });
  }
  if (platform() === 'ios') {
    byId('backupNote').textContent += ' If this iPhone is backed up to iCloud or a computer, that backup includes your SikLo records.';
  }

  // ---------- Appearance ----------
  const themeState = () => { byId('themeState').textContent = getTheme() === 'dark' ? 'Dark' : 'Light'; };
  themeState();
  byId('themeBtn').addEventListener('click', () => { switchTheme(); themeState(); });

  // ---------- Optional language model ----------
  const modelBtn = byId<HTMLButtonElement>('modelBtn');
  const renderModel = (fraction?: number) => {
    const status = modelStatus();
    const [small, state] = status === 'saving'
      ? [`Copying to this device, ${Math.floor((fraction ?? 0) * 100)}%`, 'Stop']
      : status === 'absent' || status === 'unsupported' ? ['Optional. Ask SikLo works fully without it', 'Add']
        : ['Added. Works offline', 'On'];
    byId('modelText').innerHTML = `<b>Extra wording for Ask</b><small>${small}</small>${status === 'saving' ? `<span class="bar" style="display:block"><i style="width:${(fraction ?? 0) * 100}%"></i></span>` : ''}`;
    byId('modelState').textContent = state;
  };
  // Left out altogether where the device could not run it, rather than offered and then failing
  modelBtn.hidden = !(ASSISTANT && FULL_AI && deviceCanRunModel());
  if (!modelBtn.hidden) { renderModel(); void findSavedModel().then(() => { if (!signal.aborted) renderModel(); }); }

  const finish = (r: SaveResult) => {
    if (!signal.aborted) renderModel();
    toast(r.ok ? 'Added. Look for "Say it another way" in Ask' : PROBLEM[r.problem], r.ok ? 3200 : 5000);
  };
  let shownPercent = -1;
  const progress = (f: number) => {
    const p = Math.floor(f * 100);
    if (p !== shownPercent && !signal.aborted) { shownPercent = p; renderModel(f); }
  };

  modelBtn.addEventListener('click', async () => {
    const status = modelStatus();
    if (status === 'saving') { cancelSaving(); return; }
    if (status !== 'absent') {
      if (await confirmSheet({ title: 'Remove the language model?', body: `Frees about ${SIZE}. Ask SikLo keeps working, and your records are not touched.`, yes: 'Remove it', no: 'Keep it' })) {
        await removeModel();
        if (!signal.aborted) renderModel();
        toast('Removed');
      }
      return;
    }
    const el = addSheet(`<h3>Extra wording for Ask</h3>
      <p class="sub">SikLo already answers from your records and its library. Adding a language model lets you tap “Say it another way” on an answer.
        It runs on this device, and SikLo checks its wording and drops anything that strays from the original answer.</p>
      <p class="sub">It is ${esc(MODEL.name)}, about ${SIZE}. A reply can take up to a minute or more, depending on the device.</p>
      <button class="btn" type="button" data-net>Download ${SIZE}</button>
      <p class="thint">From ${esc(MODEL.host)}, once. That site sees your internet address, as any website does, and nothing about you or your cycle. Wi-Fi is best.</p>
      <button class="btn ghost" type="button" data-file>Choose a file I already have</button>
      <input type="file" accept=".gguf" hidden>
      <button class="textlink" type="button" data-no>Not now</button>`, 'Extra wording for Ask');
    const pick = el.querySelector<HTMLInputElement>('input')!;
    el.querySelector('[data-net]')!.addEventListener('click', () => { closeSheet(); void saveFromInternet(progress).then(finish); renderModel(0); });
    el.querySelector('[data-file]')!.addEventListener('click', () => pick.click());
    pick.addEventListener('change', () => {
      const f = pick.files?.[0];
      if (!f) return;
      closeSheet();
      void saveFromFile(f, progress).then(finish);
    });
    el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
    openSheet(el, () => setTimeout(() => el.remove(), 60_000));   // kept briefly: the file picker reports back to it
  });

  // ---------- Delete ----------
  byId('wipeBtn').addEventListener('click', async () => {
    if (!await confirmSheet({ title: 'Delete everything?', body: `Your setup answers, period dates, daily logs and shared calendars are removed from this device, and people you share with lose access. This cannot be undone.${isNative() ? ' The app lock is turned off too. Backup files you saved elsewhere are not touched.' : ' Backup files you saved elsewhere are not touched.'}`, yes: 'Delete my data', no: 'Keep my data' })) return;
    wipe();
    if (isNative()) void import('@lib/protect').then((p) => p.unprotect()).catch(() => undefined);
    if (isNative()) void import('@lib/nativeReminders').then((r) => r.refresh());
    goTo('index', 'back');
  });
}
