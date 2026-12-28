/**
 * The steps for sharing: who the person is, what they may see, then the link and its code.
 * Opened from Profile and Calendar. The rules are in share.ts.
 */
import { estimateUnsuitable } from './context';
import { diffDays, parseDate } from './cycle';
import { buildCycleView, type CycleView } from './cycleView';
import { esc, todayIso } from './dom';
import { isNative } from './native';
import { buildShared, fingerprint, KEEP_DAYS, makeLink, MAX_NAME, newCode, newId, RELATIONSHIPS, showCode, tidyName, type Relationship } from './share';
import { forgetPerson, keepPerson, people, type Person } from './shareStore';
import { message, WHO } from './shareWords';
import { addSheet, closeSheet, confirmSheet, openSheet } from './sheet';
import { load, savedName } from './store';
import { toast } from './toast';
import { loadTracking } from './tracking';

const ADULT = 18;
const gone = (el: HTMLElement) => () => { setTimeout(() => el.remove(), 300); };
const later = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function currentView(): CycleView | null {
  const saved = load();
  return saved && buildCycleView(saved.periods, todayIso(), loadTracking().ovulation, { estimate: !estimateUnsuitable(saved.profile.life_stage) });
}
const isAdult = (): boolean => {
  const dob = load()?.profile.dob;
  return !dob || diffDays(parseDate(dob), parseDate(todayIso())) >= ADULT * 365.25;
};

/** Whether the dates changed since this person's link was made. */
export function needsUpdate(p: Person): boolean {
  const view = currentView();
  return !!view && fingerprint(view, load()!.periods, p) !== p.was;
}

/** `changed` runs whenever the list of people may have changed. */
export function shareCalendar(changed: () => void): void {
  if (!currentView()) { toast('Add a period date first, then you can share', 3500); return; }
  const el = addSheet(`<h3>Who is this person to you?</h3>
    <p class="sub">Share only if you want to. You choose what they see, and nobody should make you share it.</p>
    <div class="picks">${RELATIONSHIPS.map((r) => `<button type="button" data-as="${r}"><b>${WHO[r].label}</b><small>${WHO[r].detail}</small></button>`).join('')}</div>
    <button class="textlink" type="button" data-no>Not now</button>`, 'Who is this person to you?');
  el.addEventListener('click', (e) => {
    const t = e.target as Element, as = t.closest<HTMLElement>('[data-as]')?.dataset.as as Relationship | undefined;
    if (as) chooseWhat({ id: newId(), code: newCode(), name: '', from: savedName(), as, phase: as === 'partner', fertile: false, widget: as === 'partner', sent: '', was: '' }, changed);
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
      <p class="thint">Symptoms, moods, notes, intercourse and past cycles are never included.</p>
      <p class="thint bad" role="alert"></p>
      <button class="btn" type="submit">Make the link</button><button class="btn ghost" type="button" data-no>Cancel</button>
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
    const ok = await makeAndShow(next, changed, () => live);
    if (ok) return;
    go.disabled = false;
    go.textContent = 'Make the link';
    hint.textContent = 'That did not work. Nothing was shared.';
  });
  openSheet(el, () => { live = false; gone(el)(); });
}

/** Locks today's dates into a link and shows it. False when it could not. */
async function makeAndShow(p: Person, changed: () => void, live: () => boolean): Promise<boolean> {
  const view = currentView();
  if (!view) return false;
  try {
    const text = message(p.from, await makeLink(buildShared(view, p), p.id, p.code));
    if (live()) ready({ ...p, was: fingerprint(view, load()!.periods, p) }, text, changed);
    return true;
  } catch {
    return false;
  }
}

/** Made before this sheet opens, because a browser only opens its share window straight from a tap. */
function ready(p: Person, text: string, changed: () => void): void {
  const canSend = isNative() || typeof navigator.share === 'function';
  const el = addSheet(`<h3>Ready for ${esc(p.name)}</h3>
    <p class="sub">${p.sent ? `Send the new link. It opens with the same code as before.` : 'Send the link in any chat. Tell them the code in person or on a call, not in the same chat.'}</p>
    <div class="code"><small>Code</small><b>${showCode(p.code)}</b></div>
    ${canSend ? '<button class="btn" type="button" data-send>Send the link</button>' : ''}
    <button class="btn${canSend ? ' ghost' : ''}" type="button" data-copy>Copy the message</button>
    <p class="thint">The dates are locked inside the link, and SikLo has no server that keeps them. They do not update by themselves: when your dates change, send a new link. ${esc(p.name)}\u2019s copy disappears ${KEEP_DAYS} days after you made it.</p>
    <button class="textlink" type="button" data-no>Done</button>`, `Ready for ${p.name}`);
  // Listed only once the message has left this sheet
  const handedOver = () => { keepPerson({ ...p, sent: new Date().toISOString() }); changed(); };
  el.querySelector('[data-send]')?.addEventListener('click', async () => {
    try {
      if (isNative()) await (await import('./nativeShare')).sendText(text);
      else await navigator.share({ text });
      handedOver();
    } catch { /* closed without choosing: the buttons are still there */ }
  });
  el.querySelector('[data-copy]')!.addEventListener('click', async () => {
    if (!await copyText(text)) { toast('Copying is blocked here', 3000); return; }
    handedOver();
    toast('Copied. Paste it in your chat', 2600);
  });
  el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
  openSheet(el, gone(el));
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older web views: the way below */ }
  const box = document.createElement('textarea');
  box.value = text;
  (document.querySelector('.sheet.show') ?? document.body).append(box);
  box.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { box.remove(); }
}

/** One person already shared with. */
export function openPerson(p: Person, changed: () => void): void {
  const el = addSheet(`<h3>${esc(p.name)}</h3>
    <p class="sub">${WHO[p.as].label.replace(/^My/, 'Your')}. Last link made ${later(p.sent)}.${needsUpdate(p) ? ' Your dates have changed since then.' : ''}</p>
    <div class="code"><small>Code</small><b>${showCode(p.code)}</b></div>
    <button class="btn" type="button" data-new>Send a new link</button>
    <button class="btn ghost" type="button" data-edit>Change what they see</button>
    <button class="textlink" type="button" data-stop>Stop sharing</button>`, p.name);
  let live = true;
  el.querySelector('[data-new]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    b.textContent = 'Locking\u2026';
    if (await makeAndShow(p, changed, () => live)) return;
    b.disabled = false;
    b.textContent = 'Send a new link';
    toast('That did not work. Nothing was shared.', 3500);
  });
  el.querySelector('[data-edit]')!.addEventListener('click', () => chooseWhat(p, changed));
  el.querySelector('[data-stop]')!.addEventListener('click', async () => {
    const yes = await confirmSheet({
      title: `Stop sharing with ${p.name}?`, yes: 'Stop sharing', no: 'Keep sharing',
      body: `They get no new dates. SikLo cannot reach into their device, so what you already sent stays there until ${later(new Date(Date.parse(p.sent) + KEEP_DAYS * 86_400_000).toISOString())}, then disappears.`,
    });
    if (!yes) return;
    forgetPerson(p.id);
    changed();
    toast('Stopped. No new dates will be sent');
  });
  openSheet(el, () => { live = false; gone(el)(); });
}

const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

/** Fills Profile's list of people. */
export function mountPeople(list: HTMLElement): void {
  const render = () => {
    list.innerHTML = people().map((p) => `<button class="rowbtn" type="button" data-id="${esc(p.id)}"><span class="grow"><b>${esc(p.name)}</b><small>${needsUpdate(p) ? 'Your dates changed. Send a new link' : `Link made ${later(p.sent)}`}</small></span>${CHEVRON}</button>`).join('');
  };
  list.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
    const p = people().find((x) => x.id === id);
    if (p) openPerson(p, render);
  });
  document.getElementById('shareBtn')?.addEventListener('click', () => shareCalendar(render));
  render();
}
