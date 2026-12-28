/**
 * Keeps shared calendars in step, through the service in api/share/[id].js.
 *
 * The person sharing: whenever their dates or choices change, and every few days so the
 * calendar does not run out, the newest version is locked and sent. Without a connection
 * it waits for the next chance. The other person: fetched when SikLo opens or comes back.
 *
 * Nothing is contacted unless someone shares or opened a shared calendar.
 */
import { estimateUnsuitable } from './context';
import { buildCycleView, type CycleView } from './cycleView';
import { todayIso } from './dom';
import { onSaved } from './saved';
import { addressOf, buildShared, fingerprint, lock, ShareError, unlock, type Shared } from './share';
import { ended, ending, forgetPerson, forgetReceived, keepPerson, people, received, updateReceived, type Person } from './shareStore';
import { widgetPlan } from './shareWords';
import { load } from './store';
import { loadTracking } from './tracking';

const REFRESH = 3 * 86_400_000;
const WAIT = 15_000;

export function currentView(): CycleView | null {
  const saved = load();
  return saved && buildCycleView(saved.periods, todayIso(), loadTracking().ovulation, { estimate: !estimateUnsuitable(saved.profile.life_stage) });
}

/** Whether this person still has older dates than the records here. */
export function behind(p: Person): boolean {
  const view = currentView();
  return !!view && fingerprint(view, p) !== p.was;
}

async function ask(id: string, init: RequestInit = {}): Promise<Response> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT);
  try {
    return await fetch(addressOf(id), { ...init, signal: stop.signal, cache: 'no-store', credentials: 'omit' });
  } catch {
    throw new ShareError('offline');
  } finally {
    clearTimeout(timer);
  }
}
const asOwner = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Sends the newest dates and keeps what was sent. Throws when they did not arrive. */
export async function send(p: Person): Promise<void> {
  const view = currentView();
  if (!view) return;
  const shared = buildShared(view, p), was = fingerprint(view, p);
  const r = await ask(p.id, { method: 'PUT', headers: { ...asOwner(p.token), 'Content-Type': 'text/plain' }, body: await lock({ shared, plan: widgetPlan(shared, todayIso()) }, p.id, p.key) });
  if (r.status === 410) { forgetPerson(p.id); throw new ShareError('ended'); }   // stopped from another phone
  if (!r.ok) throw new ShareError('offline');
  keepPerson({ ...p, sent: shared.made, was });
}

/** The newest dates for a link. */
export async function fetchShared(id: string, key: string): Promise<Shared> {
  const r = await ask(id);
  if (r.status === 410) throw new ShareError('ended');
  if (r.status === 404) throw new ShareError('missing');
  if (!r.ok) throw new ShareError('offline');
  return unlock(await r.text(), id, key);
}

// One round at a time, and one more afterwards if something changed meanwhile
let running: Promise<void> | null = null, again = false;
export function sync(): Promise<void> {
  if (running) { again = true; return running; }
  running = round().finally(() => {
    running = null;
    if (again) { again = false; void sync(); }
  });
  return running;
}

async function round(): Promise<void> {
  for (const e of ending()) {
    const r = await ask(e.id, { method: 'DELETE', headers: asOwner(e.token) }).catch(() => null);
    if (r?.ok) ended(e.id);
  }
  for (const p of people()) {
    if (behind(p) || Date.now() - Date.parse(p.sent) > REFRESH) await send(p).catch(() => undefined);
  }
  for (const r of received()) {
    try {
      const shared = await fetchShared(r.id, r.key);
      // Never back to older dates, whatever the service answers
      if (Date.parse(shared.made) > Date.parse(r.shared.made)) updateReceived({ ...r, shared });
    } catch (e) {
      if (e instanceof ShareError && e.problem === 'ended') forgetReceived(r.id);
    }
  }
}

/** Runs `fn` when a round changed what is on this device. */
export function whenChanged(signal: AbortSignal, fn: () => void): void {
  let before = JSON.stringify(received());
  const stop = onSaved(() => {
    const now = JSON.stringify(received());
    if (now !== before) { before = now; fn(); }
  });
  signal.addEventListener('abort', stop);
}

export function keepInStep(): void {
  void sync();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A moment after the last change, so a few quick edits go out once
  onSaved(() => {
    if (!ending().length && !people().some(behind)) return;
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), 1200);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sync(); });
  window.addEventListener('online', () => void sync());
}
