/**
 * The steps for sharing: who the person is, what they may see, then the link and its code.
 * The link is made once for each person and stays the same (shareSync.ts keeps it current).
 * Opened from Profile, Calendar and Ask SikLo. The rules are in share.ts.
 */
import { diffDays, parseDate } from './cycle';
import { esc, todayIso } from './dom';
import { isNative } from './native';
import { onSaved } from './saved';
import { linkText, makeKey, MAX_NAME, newCode, newLink, newToken, RELATIONSHIPS, ShareError, showCode, tidyName, type Relationship } from './share';
import { forgetPerson, people, type Person } from './shareStore';
import { behind, currentView, send, sync } from './shareSync';
import { message, WHO } from './shareWords';
import { addSheet, closeSheet, confirmSheet, openSheet } from './sheet';
import { load, savedName } from './store';
import { toast } from './toast';

const ADULT = 18;
const gone = (el: HTMLElement) => () => { setTimeout(() => el.remove(), 300); };
const onDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const isAdult = (): boolean => {
  const dob = load()?.profile.dob;
  return !dob || diffDays(parseDate(dob), parseDate(todayIso())) >= ADULT * 365.25;
};

/** `changed` runs whenever the list of people may have changed. */
export function shareCalendar(changed: () => void): void {
  if (!currentView()) { toast('Add a period date first, then you can share', 3500); return; }
  const el = addSheet(`<h3>Who is this person to you?</h3>
    <p class="sub">Share only if you want to. You choose what they see, and nobody should make you share it.</p>
    <div class="picks">${RELATIONSHIPS.map((r) => `<button type="button" data-as="${r}"><b>${WHO[r].label}</b><small>${WHO[r].detail}</small></button>`).join('')}</div>
    <button class="textlink" type="button" data-no>Not now</button>`, 'Who is this person to you?');
  el.addEventListener('click', (e) => {
    const t = e.target as Element, as = t.closest<HTMLElement>('[data-as]')?.dataset.as as Relationship | undefined;
    if (as) chooseWhat({ ...newLink(), code: newCode(), key: '', token: newToken(), name: '', from: savedName(), as, phase: as === 'partner', fertile: false, widget: as === 'partner', sent: '', was: '' }, changed);
    else if (t.closest('[data-no]')) closeSheet();
  });
  openSheet(el, gone(el));
}

function chooseWhat(p: Person, changed: () => void): void {
  const mayShareFertile = p.as === 'partner' && isAdult();
  const row = (name: string, on: boolean, title: string, detail: string) =>
    `<label class="choice"><input type="checkbox" name="${name}"${on ? ' checked' : ''}><span><b>${title}</b><small>${detail}</small></span></label>`;
  const el = addSheet(`<h3>What they will see</h3>
    <form novalidate>
      <label class="pwlabel">Their name<input class="pwinput" name="name" maxlength="${MAX_NAME}" autocomplete="off" value="${esc(p.name)}"></label>
      <label class="pwlabel">Your name, as they know you<input class="pwinput" name="from" maxlength="${MAX_NAME}" autocomplete="off" value="${esc(p.from)}"></label>
      <div class="choices">
        <label class="choice"><input type="checkbox" checked disabled><span><b>Period dates</b><small>This period and the estimate for the next one</small></span></label>
        ${row('phase', p.phase, 'What this time can be like', 'Your cycle day, and what is common around then')}
        ${mayShareFertile ? row('fertile', p.fertile, 'Estimated fertile days', 'Only an estimate. It is not birth control') : ''}
        ${row('widget', p.widget, 'Home Screen widget', 'In the phone app. Others may see it on their screen')}
      </div>
      <p class="thint">Symptoms, moods, notes, intercourse and past cycles are never included. What you share is locked on this device, then kept by SikLo\u2019s sharing service, which cannot read it. When your dates change, they see the change.</p>
      <p class="thint bad" role="alert"></p>
      <button class="btn" type="submit">${p.sent ? 'Save' : 'Make the link'}</button><button class="btn ghost" type="button" data-no>Cancel</button>
    </form>`, 'What they will see');
  const form = el.querySelector('form')!, hint = el.querySelector('.thint.bad')!, go = el.querySelector<HTMLButtonElement>('[type=submit]')!;
  const field = (name: string) => form.querySelector<HTMLInputElement>(`[name=${name}]`);
  let live = true;
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    const next: Person = {
      ...p, name: tidyName(field('name')!.value), from: tidyName(field('from')!.value),
      phase: field('phase')!.checked, fertile: field('fertile')?.checked ?? false, widget: field('widget')!.checked,
    };
    hint.textContent = !next.name ? 'Add their name, so you can tell who you share with.' : !next.from ? 'Add your name, so they know whose calendar it is.' : '';
    if (hint.textContent) return;
    go.disabled = true;
    go.textContent = 'Locking\u2026';
    try {
      next.key ||= await makeKey(next, next.code);
      if (!live) return;
      await send(next);
      changed();
      if (!live) return;
      if (p.sent) { closeSheet(); toast('Saved. They see the change'); } else ready(next, changed);
    } catch (err) {
      go.disabled = false;
      go.textContent = p.sent ? 'Save' : 'Make the link';
      hint.textContent = err instanceof ShareError && err.problem === 'ended' ? 'Sharing with them was stopped from another phone.' : 'SikLo could not reach the sharing service. Check your connection and try again. Nothing was shared.';
    }
  });
  openSheet(el, () => { live = false; gone(el)(); });
}

function ready(p: Person, changed: () => void): void {
  const text = message(p.from, linkText(p));
  const canSend = isNative() || typeof navigator.share === 'function';
  const el = addSheet(`<h3>Ready for ${esc(p.name)}</h3>
    <p class="sub">Send the link in any chat. Tell them the code in person or on a call, not in the same chat.</p>
    <div class="code"><small>Code</small><b>${showCode(p.code)}</b></div>
    ${canSend ? '<button class="btn" type="button" data-send>Send the link</button>' : ''}
    <button class="btn${canSend ? ' ghost' : ''}" type="button" data-copy>Copy the message</button>
    <p class="thint">You send this once. The link stays the same, and ${esc(p.name)} sees your newest dates whenever you are both online. You can stop at any time in Profile.</p>
    <button class="textlink" type="button" data-no>Done</button>`, `Ready for ${p.name}`);
  handOver(el, text);
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  openSheet(el, () => { gone(el)(); changed(); });
}

/** The two buttons that let the message out of the app. */
function handOver(el: HTMLElement, text: string): void {
  el.querySelector('[data-send]')?.addEventListener('click', async () => {
    try {
      if (isNative()) await (await import('./nativeShare')).sendText(text);
      else await navigator.share({ text });
    } catch { /* closed without choosing: the buttons are still there */ }
  });
  el.querySelector('[data-copy]')?.addEventListener('click', async () => {
    if (await copyText(text)) toast('Copied. Paste it in your chat', 2600);
    else toast('Copying is blocked here', 3000);
  });
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older web views: the way below */ }
  const box = document.createElement('textarea');
  box.value = text;
  (document.querySelector('.sheet.show') ?? document.body).append(box);
  box.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { box.remove(); }
}

const state = (p: Person) => (behind(p) ? 'Waiting for a connection to send your newest dates' : `Up to date since ${onDay(p.sent)}`);

/** One person already shared with. */
export function openPerson(p: Person, changed: () => void): void {
  const el = addSheet(`<h3>${esc(p.name)}</h3>
    <p class="sub">${WHO[p.as].label.replace(/^My/, 'Your')}. ${state(p)}.</p>
    <div class="code"><small>Code</small><b>${showCode(p.code)}</b></div>
    <button class="btn" type="button" data-edit>Change what they see</button>
    <button class="btn ghost" type="button" data-copy>Copy the link again</button>
    <button class="textlink" type="button" data-stop>Stop sharing</button>`, p.name);
  handOver(el, message(p.from, linkText(p)));
  el.querySelector('[data-edit]')!.addEventListener('click', () => chooseWhat(p, changed));
  el.querySelector('[data-stop]')!.addEventListener('click', async () => {
    const yes = await confirmSheet({
      title: `Stop sharing with ${p.name}?`, yes: 'Stop sharing', no: 'Keep sharing',
      body: 'The dates are erased from the sharing service and the link stops working. Their copy goes the next time their SikLo is online. SikLo cannot take back what they already saw or saved as a picture.',
    });
    if (!yes) return;
    forgetPerson(p.id);
    changed();
    await sync();
    toast(navigator.onLine ? 'Stopped sharing' : 'Stops as soon as you are online', 3000);
  });
  openSheet(el, gone(el));
}

const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

/** Fills Profile's list of people. */
export function mountPeople(list: HTMLElement, signal: AbortSignal): void {
  const render = () => {
    list.innerHTML = people().map((p) => `<button class="rowbtn" type="button" data-id="${esc(p.id)}"><span class="grow"><b>${esc(p.name)}</b><small>${state(p)}</small></span>${CHEVRON}</button>`).join('');
  };
  list.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
    const p = people().find((x) => x.id === id);
    if (p) openPerson(p, render);
  });
  document.getElementById('shareBtn')?.addEventListener('click', () => shareCalendar(render));
  render();
  signal.addEventListener('abort', onSaved(render));   // "waiting" goes once it was sent
}
