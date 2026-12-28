// Profile: saved periods, setup answers, appearance, sharing,
// what is and is not private, and deleting everything from this device.
import { diffDays, parseDate } from '@lib/cycle';
import { byId } from '@lib/dom';
import { isNative, platform } from '@lib/native';
import { goTo } from '@lib/nav';
import { mountOwnRows } from '@lib/ownReminders';
import { redirect } from '@lib/router';
import { mountPeople } from '@lib/shareSheets';
import { received } from '@lib/shareStore';
import { confirmSheet } from '@lib/sheet';
import { load, savedName, wipe } from '@lib/store';
import { mountTabbar } from '@lib/tabbar';
import { getTheme, switchTheme } from '@lib/theme';

const SHOWN = 5;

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

  mountOwnRows(signal);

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

  // ---------- Delete ----------
  byId('wipeBtn').addEventListener('click', async () => {
    if (!await confirmSheet({ title: 'Delete everything?', body: `Your setup answers, period dates, daily logs, reminders and shared calendars are removed from this device, and people you share with lose access. This cannot be undone.${isNative() ? ' The app lock is turned off too. Backup files you saved elsewhere are not touched.' : ' Backup files you saved elsewhere are not touched.'}`, yes: 'Delete my data', no: 'Keep my data' })) return;
    wipe();
    if (isNative()) void import('@lib/protect').then((p) => p.unprotect()).catch(() => undefined);
    if (isNative()) void import('@lib/nativeReminders').then((r) => r.refresh());
    goTo('index', 'back');
  });
}
