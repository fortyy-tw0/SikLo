/**
 * The screens for the reminders someone sets for themselves: a daily pill and pregnancy
 * tests. Set in Profile, answered on Today. The rules are in pill.ts.
 *
 * On the website too: it cannot send a notification, but Today shows what is due.
 */
import { addDays, parseDate, toISO } from './cycle';
import { byId, esc, todayIso } from './dom';
import { isNative } from './native';
import {
  breakPill, HISTORY_DAYS, markPill, MAX_NOTE, MAX_WORDS, pillHistory, pillNow, pillOn, setPill, stopPill, testsDue,
  type Answer, type Now, type PillRecord, type PillStatus,
} from './pill';
import { PILL_WORDS } from './reminders';
import { FIXED_REPLIES } from './safety';
import { addSheet, closeSheet, confirmSheet, openSheet } from './sheet';
import { isTime, timeOf } from './time';
import { toast } from './toast';
import { lastSaveWorked, loadTracking, saveTracking, type Tracking } from './tracking';

const now = (): Now => ({ date: todayIso(), time: timeOf(new Date()) });
const tomorrow = () => toISO(addDays(parseDate(todayIso()), 1));
const clock = (time: string) => new Date(`2000-01-01T${time}:00`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const day = (date: string) => parseDate(date).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
/** "today", "yesterday", "tomorrow" or the date. */
const near = (date: string) => {
  const today = todayIso();
  return date === today ? 'today' : date === tomorrow() ? 'tomorrow' : date === toISO(addDays(parseDate(today), -1)) ? 'yesterday' : day(date);
};
const remove = (el: HTMLElement) => () => { setTimeout(() => el.remove(), 300); };

/** Saves, then lets the phone replace what it has scheduled. False when nothing was kept. */
function save(change: (t: Tracking) => void, said: string, ask = false): boolean {
  saveTracking(change);
  if (!lastSaveWorked()) { toast('Saving is blocked on this device'); return false; }
  toast(said);
  if (isNative()) {
    void import('./nativeReminders').then(async (r) => {
      if (ask && !await r.allowed()) toast(r.NOT_ALLOWED, 5000);
      await r.refresh();
    });
  }
  return true;
}
const savePill = (change: (p: PillRecord) => PillRecord, said: string, ask = false) => save((t) => { t.pill = change(t.pill); }, said, ask);

// ---------- Today ----------
const button = (act: string, label: string, name: string) => `<button class="logopt" type="button" data-act="${act}" aria-label="${esc(name)}">${label}</button>`;

function pillRow(p: PillRecord): string {
  const d = pillNow(p, now()), on = pillOn(p);
  if (!d) return on && on.from > todayIso() ? `<div class="own"><p><b>Daily pill</b><small>Starts ${near(on.from)} at ${clock(on.time)}</small></p></div>` : '';
  const when = `${d.date === todayIso() ? '' : 'yesterday, '}${d.time ? clock(d.time) : ''}`;
  const line: Record<PillStatus, string> = {
    later: `Today at ${when}`, due: `Time for it: ${when}`, missed: `Missed: ${when}`, taken: 'Marked as taken', skipped: 'Marked as skipped',
  };
  const done = d.status === 'taken' || d.status === 'skipped';
  return `<div class="own" data-date="${d.date}" data-status="${d.status}"><p><b>Daily pill</b><small>${line[d.status]}</small></p>
    <span>${done ? button('undo', 'Undo', 'Undo the pill mark') : button('taken', 'Taken', 'Mark the pill as taken') + button('skipped', 'Skipped', 'Mark the pill as skipped')}</span></div>
    ${d.status === 'missed' ? `<p class="thint">Took it and forgot to say so? Mark it as taken. ${esc(FIXED_REPLIES.missed_pill)}</p>` : ''}`;
}

/** Today's card. Hidden while there is nothing to answer. */
export function mountOwn(card: HTMLElement, signal: AbortSignal): void {
  const render = () => {
    const t = loadTracking();
    card.innerHTML = pillRow(t.pill) + testsDue(t.tests, todayIso()).map((x) =>
      `<div class="own" data-test="${esc(x.id)}"><p><b>Pregnancy test</b><small>Planned for ${near(x.date)}${x.note ? `. ${esc(x.note)}` : ''}</small></p>
        <span>${button('done', 'Done', 'Mark the pregnancy test as done')}${button('drop', 'Not needed', 'Remove the pregnancy-test reminder')}</span></div>`).join('');
    card.hidden = !card.innerHTML;
  };
  card.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    const row = (e.target as Element).closest<HTMLElement>('.own');
    if (!act || !row) return;
    const { date, test } = row.dataset;
    if (test) {
      save((t) => { t.tests = act === 'done' ? t.tests.map((x) => (x.id === test ? { ...x, done: true } : x)) : t.tests.filter((x) => x.id !== test); },
        act === 'done' ? 'Marked as done' : 'Reminder removed');
    } else if (date) {
      const answer = act === 'undo' ? null : act as Answer;
      savePill((p) => markPill(p, date, answer), answer ? `Marked as ${answer}` : 'Mark removed');
    }
    render();
  });
  // Left open overnight, or past the time
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); }, { signal });
  render();
}

// ---------- Profile ----------
/** Fills the "Daily pill" and "Pregnancy test" rows of Profile's "Reminders". */
export function mountOwnRows(signal: AbortSignal): void {
  const render = () => {
    if (signal.aborted) return;
    const { pill, tests } = loadTracking(), on = pillOn(pill), next = tests.filter((t) => !t.done).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    byId('pillState').textContent = !on ? 'Off' : on.from > tomorrow() ? 'On a break' : clock(on.time);
    byId('testState').textContent = next ? day(next.date) : 'None';
  };
  byId('pillBtn').addEventListener('click', () => openPill(render));
  byId('testBtn').addEventListener('click', () => openTests(render));
  byId('remindNote').textContent = isNative()
    ? 'Reminders say only “SikLo” and a few plain words. They never mention your period, a pill or a test, even on a locked screen, unless you write your own words for the pill.'
    : 'The website cannot send notifications, so these show on Today when you open SikLo. The phone app can send them.';
  render();
}

const LABEL: Record<PillStatus, string> = { taken: 'Taken', skipped: 'Skipped', missed: 'Missed', due: 'Not marked yet', later: '' };

function openPill(changed: () => void): void {
  const { pill } = loadTracking(), on = pillOn(pill);
  const el = addSheet(`<h3>Daily pill</h3>
    <p class="sub">${on ? (on.from > todayIso() ? `It starts ${near(on.from)}.` : 'Mark it on Today as taken or skipped. After two hours without a mark, it shows as missed.') : 'Enter the time you already take it. SikLo does not suggest one.'}</p>
    <form novalidate>
      <label class="pwlabel">Time<input class="pwinput" type="time" name="time" required value="${on?.time ?? ''}"></label>
      ${isNative() ? `<label class="pwlabel">What the notification says<input class="pwinput" type="text" name="words" maxlength="${MAX_WORDS}" autocomplete="off" placeholder="${esc(PILL_WORDS)}" value="${esc(pill.words)}"></label>
      <p class="thint">Anyone who sees your phone can read it. It can come a few minutes late.</p>` : ''}
      <p class="thint bad" role="alert"></p>
      <button class="btn" type="submit">${on ? 'Save' : 'Turn on'}</button>
    </form>
    ${on ? '<button class="btn ghost" type="button" data-break>Take a break</button><button class="btn ghost" type="button" data-off>Turn off</button>' : ''}
    <p class="thint">This only keeps track. It cannot tell you whether you are protected from pregnancy.</p>
    <section data-history></section>`, 'Daily pill');

  const history = el.querySelector<HTMLElement>('[data-history]')!;
  const showHistory = () => {
    const days = pillHistory(loadTracking().pill, now());
    const count = (s: PillStatus) => days.filter((d) => d.status === s).length;
    history.innerHTML = days.length ? `<h4>Last ${HISTORY_DAYS} days</h4><p class="thint">${count('taken')} taken, ${count('skipped')} skipped, ${count('missed')} missed. Tap a day to change it.</p>
      <div class="daystrip">${days.map((d) => `<button type="button" data-d="${d.date}">${day(d.date)}<span>${LABEL[d.status]}</span></button>`).join('')}</div>` : '';
  };
  showHistory();
  history.addEventListener('click', (e) => {
    const date = (e.target as Element).closest<HTMLElement>('[data-d]')?.dataset.d;
    if (date) openPillDay(date, () => openPill(changed));
  });

  const form = el.querySelector('form')!, words = form.querySelector<HTMLInputElement>('[name=words]');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const time = form.querySelector<HTMLInputElement>('[name=time]')!.value;
    if (!isTime(time)) { form.querySelector('.bad')!.textContent = 'Choose the time you take it.'; return; }
    closeSheet();
    savePill((p) => setPill(p, time, words?.value ?? p.words, now()), 'Saved on this device', true);
    changed();
  });
  el.querySelector('[data-off]')?.addEventListener('click', () => {
    closeSheet();
    savePill((p) => stopPill(p, now()), 'Pill reminder is off');
    changed();
  });
  el.querySelector('[data-break]')?.addEventListener('click', () => openBreak(changed));
  openSheet(el, remove(el));
}

function openPillDay(date: string, back: () => void): void {
  const el = addSheet(`<h3>${day(date)}</h3><p class="sub">What happened with your pill?</p>
    <div class="daystrip"><button type="button" data-a="taken">Taken</button><button type="button" data-a="skipped">Skipped</button><button type="button" data-a="">No mark</button></div>`, 'Pill on this day');
  el.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === undefined) return;
    savePill((p) => markPill(p, date, (a || null) as Answer | null), 'Saved on this device');
    back();
  });
  openSheet(el, remove(el));
}

function openBreak(changed: () => void): void {
  const el = addSheet(`<h3>Take a break</h3><p class="sub">For example, the days between packs. SikLo stops asking, and those days do not count as missed.</p>
    <form novalidate><label class="pwlabel">First day you take it again<input class="pwinput" type="date" name="again" required min="${tomorrow()}"></label>
      <p class="thint bad" role="alert"></p><button class="btn" type="submit">Start the break</button><button class="btn ghost" type="button" data-no>Cancel</button></form>`, 'Take a break');
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  el.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const again = el.querySelector<HTMLInputElement>('[name=again]')!.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(again) || again <= todayIso()) { el.querySelector('.bad')!.textContent = 'Choose a day after today.'; return; }
    closeSheet();
    savePill((p) => breakPill(p, again, now()), `Starts again ${near(again)}`);
    changed();
  });
  openSheet(el, remove(el));
}

function openTests(changed: () => void): void {
  const waiting = loadTracking().tests.filter((t) => !t.done).sort((a, b) => (a.date < b.date ? -1 : 1));
  const el = addSheet(`<h3>Pregnancy test</h3><p class="sub">Choose a day to be reminded of. It stays on Today until you mark it done.</p>
    <form novalidate>
      <label class="pwlabel">Day<input class="pwinput" type="date" name="date" required min="${todayIso()}"></label>
      <label class="pwlabel">Note, if you want one<input class="pwinput" type="text" name="note" maxlength="${MAX_NOTE}" autocomplete="off"></label>
      <p class="thint bad" role="alert"></p>
      <button class="btn" type="submit">Add reminder</button>
    </form>
    ${waiting.length ? `<section><h4>Coming up</h4><div class="daystrip">${waiting.map((t) => `<button type="button" data-t="${esc(t.id)}">${day(t.date)}<span>Remove</span></button>`).join('')}</div></section>` : ''}`, 'Pregnancy test');
  el.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const date = el.querySelector<HTMLInputElement>('[name=date]')!.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayIso()) { el.querySelector('.bad')!.textContent = 'Choose today or a later day.'; return; }
    const note = el.querySelector<HTMLInputElement>('[name=note]')!.value.trim();
    closeSheet();
    save((t) => { t.tests.push({ id: `${Date.now()}`, date, note, done: false }); }, `Reminder set for ${near(date)}`, true);
    changed();
  });
  el.addEventListener('click', async (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-t]')?.dataset.t;
    if (!id || !await confirmSheet({ title: 'Remove this reminder?', body: 'It will not show on Today.', yes: 'Remove', no: 'Keep it' })) return;
    save((t) => { t.tests = t.tests.filter((x) => x.id !== id); }, 'Reminder removed');
    changed();
  });
  openSheet(el, remove(el));
}
