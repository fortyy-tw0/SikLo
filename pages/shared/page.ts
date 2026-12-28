// Shared: a calendar someone else shared with this device, or the form for opening one.
// It works without a SikLo profile, so a partner does not have to set anything up.
import { addDays, parseDate, toISO } from '@lib/cycle';
import { cycleDayOf } from '@lib/cycleView';
import { byId, esc, todayIso } from '@lib/dom';
import { isNative, platform } from '@lib/native';
import { goTo } from '@lib/nav';
import { findLink, lastDay, markOn, openLink, readCode, ShareError, type Sealed, type ShareProblem } from '@lib/share';
import { forgetReceived, keepReceived, received, type Received } from '@lib/shareStore';
import { insight, statusOn, waysToHelp } from '@lib/shareWords';
import { confirmSheet } from '@lib/sheet';
import { load } from '@lib/store';
import { toast } from '@lib/toast';

const PROBLEM: Record<ShareProblem, string> = {
  not_share: 'That does not hold a SikLo calendar. Copy the whole message and paste it here.',
  newer: 'That link is from a newer SikLo. Update the app first.',
  code: 'That code does not open this link. Check both, and ask for the message again if it was cut short.',
  expired: 'That link is too old. Ask for a new one.',
};

/** From the address bar, waiting for this screen. */
let waiting: string | null = null;
export const expectLink = (text: string): void => { waiting = text; };

export default function mount(signal: AbortSignal): void {
  const today = todayIso();
  const own = load() !== null;
  byId('backBtn').addEventListener('click', () => {
    if (!byId('open').hidden && received().length) show(received()[0]);
    else goTo(own ? 'home' : 'index', 'back');
  });
  byId('ownBtn').hidden = own;
  byId('ownBtn').addEventListener('click', () => goTo('name', 'forward'));

  // ---------- Opening a link ----------
  let link: Sealed | null = null;
  const hint = (text: string) => { byId('openHint').textContent = text; };
  const showForm = () => {
    byId('view').hidden = true;
    byId('open').hidden = false;
    byId('backBtn').hidden = false;
    byId('linkBox').hidden = !!link;
    byId('openIntro').textContent = link
      ? 'Type the code from the person who sent you the link.'
      : 'Paste the message you got, then type the code the person told you.';
  };
  /** Keeps it and shows it. An older link never replaces newer dates. */
  const accept = (r: Received) => {
    const had = received().find((x) => x.id === r.id);
    const older = !!had && Date.parse(had.shared.made) > Date.parse(r.shared.made);
    if (!keepReceived(older ? had : r)) { hint('Saving is blocked on this device, so the calendar could not be kept.'); showForm(); return; }
    if (older) toast('You already have newer dates than that link', 3500);
    else if (had) toast('Dates updated');
    show(received()[0]);
  };
  const take = async (sealed: Sealed, code: string) => accept({ id: sealed.id, code, shared: await openLink(sealed, code, today) });
  const problemOf = (e: unknown) => (e instanceof ShareError ? PROBLEM[e.problem] : 'That did not work. Try again.');

  byId('openForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = byId<HTMLButtonElement>('openBtn');
    if (go.disabled) return;
    hint('');
    go.disabled = true;
    go.textContent = 'Opening\u2026';
    try {
      const sealed = link ?? findLink(byId<HTMLTextAreaElement>('linkText').value);
      const typed = byId<HTMLInputElement>('codeText').value;
      // A new link from someone already here opens with the code they gave the first time
      const code = readCode(typed) ?? (typed.trim() ? null : received().find((r) => r.id === sealed.id)?.code);
      if (!code) hint('The code has 8 letters and numbers, like ABCD-2345.');
      else await take(sealed, code);
    } catch (err) {
      if (!signal.aborted) hint(problemOf(err));
    }
    if (signal.aborted) return;
    go.disabled = false;
    go.textContent = 'Open';
  });

  // ---------- The calendar ----------
  let current: Received;
  let shown: [number, number] = [0, 0];

  function show(r: Received): void {
    current = r;
    link = null;
    byId<HTMLFormElement>('openForm').reset();
    hint('');
    byId('open').hidden = true;
    byId('view').hidden = false;
    byId('backBtn').hidden = !own;
    const s = r.shared, status = statusOn(s, today);
    byId('whoTitle').textContent = `${s.from}\u2019s calendar`;
    byId('whoIntro').textContent = `Shared with you by ${s.from}. Dates as of ${new Date(s.made).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.`;
    const all = received().sort((a, b) => (a.shared.from < b.shared.from ? -1 : 1));
    byId('whose').hidden = all.length < 2;
    byId('whose').innerHTML = all.map((x) => `<button class="logopt" type="button" data-id="${esc(x.id)}" aria-pressed="${x.id === r.id}">${esc(x.shared.from)}</button>`).join('');

    byId('status').dataset.stage = status.stage;
    byId('status').innerHTML = `<b>${esc(status.title)}</b><p>${esc(status.detail)}</p>${s.phase && !['passed', 'unknown'].includes(status.stage) ? `<span>Cycle day ${cycleDayOf(s.start, today)}</span>` : ''}`;
    const like = s.phase ? insight(status.stage) : null;
    byId('likeBox').hidden = !like;
    byId('like').textContent = like;
    const help = waysToHelp(s, status.stage);
    byId('helpBox').hidden = !help.length;
    byId('help').innerHTML = help.map((h) => `<li>${esc(h)}</li>`).join('');
    byId('fertileKey').hidden = !s.fertile;
    byId('fine').textContent = `${s.from} chose what you see here, so keep it between you. The dates are estimates and can shift.${s.fertile ? ' Fertile days are a guess too: pregnancy is possible on any day, and this is not birth control.' : ''} They do not update by themselves, and they disappear from this device after ${parseDate(lastDay(s)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' })}.`;
    byId('widgetBtn').hidden = !(isNative() && s.widget);
    const now = parseDate(today);
    shown = [now.getUTCFullYear(), now.getUTCMonth()];
    renderMonth();
  }

  function renderMonth(): void {
    const s = current.shared, first = new Date(Date.UTC(shown[0], shown[1], 1));
    byId('monthLabel').textContent = first.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
    const cells: string[] = Array(first.getUTCDay()).fill('<span></span>');
    for (let d = first; d.getUTCMonth() === first.getUTCMonth(); d = addDays(d, 1)) {
      const date = toISO(d), mark = markOn(s, date);
      const said = [d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }), date === today && 'today',
        mark && { period: 'period day', expected: 'period expected', fertile: 'fertile, estimated' }[mark]].filter(Boolean).join(', ');
      cells.push(`<span class="cell ${mark ?? ''}${date === today ? ' today' : ''}" role="img" aria-label="${said}">${d.getUTCDate()}</span>`);
    }
    byId('grid').innerHTML = cells.join('');
    const at = toISO(first).slice(0, 7);
    byId<HTMLButtonElement>('prevBtn').disabled = at <= s.start.slice(0, 7);
    byId<HTMLButtonElement>('nextBtn').disabled = at >= lastDay(s).slice(0, 7);
  }
  const step = (by: number) => {
    const d = new Date(Date.UTC(shown[0], shown[1] + by, 1));
    shown = [d.getUTCFullYear(), d.getUTCMonth()];
    renderMonth();
  };
  byId('prevBtn').addEventListener('click', () => step(-1));
  byId('nextBtn').addEventListener('click', () => step(1));
  byId('whose').addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
    const r = received().find((x) => x.id === id);
    if (r) { keepReceived(r); show(r); }
  });

  byId('pasteBtn').addEventListener('click', () => { link = null; hint(''); showForm(); window.scrollTo(0, 0); });
  byId('removeBtn').addEventListener('click', async () => {
    const name = current.shared.from;
    if (!await confirmSheet({ title: `Remove ${name}\u2019s calendar?`, body: `It is deleted from this device. ${name} is not told. To see it again you need a link and the code.`, yes: 'Remove', no: 'Keep it' })) return;
    forgetReceived(current.id);
    const left = received()[0];
    if (left) show(left);
    else goTo(own ? 'home' : 'index', 'back');
  });
  byId('widgetBtn').addEventListener('click', async () => {
    const asked = await (await import('@lib/nativeShare')).placeWidget();
    if (!asked) toast(platform() === 'ios' ? 'Hold your Home Screen, tap Edit, then Add Widget' : 'Hold your home screen, then tap Widgets', 5000);
  });

  // ---------- First view ----------
  const text = waiting;
  waiting = null;
  const have = received();
  if (!text) { if (have.length) show(have[0]); else showForm(); return; }
  try { link = findLink(text); } catch (e) { hint(problemOf(e)); }
  const known = link && have.find((r) => r.id === link!.id);
  showForm();
  if (!link || !known) return;
  // Someone already here: open it without asking for the code again
  byId('openIntro').textContent = 'Opening\u2026';
  take(link, known.code).catch((e: unknown) => {
    if (signal.aborted) return;
    showForm();
    hint(problemOf(e));
  });
}
