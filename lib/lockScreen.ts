/**
 * The app lock's screen: a keypad that covers the app. Its own keypad, so the
 * phone's keyboard never learns the code. The rules are in lock.ts.
 */
import { CODE_LENGTH } from './lock';

export interface PadOptions {
  title: string;
  text: string;
  /** Called with each full code. The pad ignores taps until it finishes. */
  onCode(code: string): Promise<void>;
  /** The link under the keypad. */
  link: { label: string; run(): void };
  /** Shows a fingerprint or face key when given. */
  biometric?: { name: string; run(): void } | null;
  /** Back closes the pad when given. The lock itself has none. */
  onCancel?(): void;
}

export interface Pad {
  say(title: string, text: string, bad?: boolean): void;
  /** No tries for this long; counts down on screen, then calls `then`. */
  wait(ms: number, then: () => void): void;
  /** Replaces the keypad with a question. */
  ask(o: { title: string; text: string; yes: string; no: string; onYes(): void; onNo(): void }): void;
  close(): void;
}

let open: { pad: Pad; onCancel?: () => void } | null = null;
export const padOpen = (): boolean => open !== null;
/** Closes a pad that can be closed. */
export function cancelPad(): boolean {
  if (!open?.onCancel) return false;
  open.onCancel();
  return true;
}

let away = false;
const hide = () => {
  const on = away || open !== null;
  document.documentElement.classList.toggle('shut', on);
  document.getElementById('app')!.inert = on;
};
/** Hides the records while the app is in the background, so they do not flash up on return. */
export function hideWhileAway(on: boolean): void { away = on; hide(); }

const PRINT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 5.5A8.5 8.5 0 0 1 20.5 12c0 1.6-.1 3-.4 4.4M3.6 10.5c-.1.5-.1 1-.1 1.5 0 1.3-.2 2.5-.7 3.6M7 19.5c.7-2.3 1-4.7 1-7.5a4 4 0 0 1 8 0c0 3-.3 5.7-1 8.2M12 12c0 3.4-.5 6.3-1.5 9"/></svg>';
const DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/></svg>';
const spoken = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s < 60 ? `${s} second${s === 1 ? '' : 's'}` : `${Math.ceil(s / 60)} minute${s <= 60 ? '' : 's'}`;
};

export function openPad(o: PadOptions): Pad {
  open?.pad.close();
  const el = document.createElement('div');
  el.id = 'pad';
  el.className = 'pad';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'padTitle');
  el.tabIndex = -1;
  el.innerHTML = `<div class="padin">
      <h2 id="padTitle"></h2><p class="padtext" role="status" aria-live="polite"></p>
      <div class="keys" data-pad>
        <div class="dots" role="img">${'<i></i>'.repeat(CODE_LENGTH)}</div>
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}
        <button type="button" class="plain" data-bio>${PRINT}</button><button type="button" data-n="0">0</button>
        <button type="button" class="plain" data-del aria-label="Delete last number">${DEL}</button>
      </div>
      <button type="button" class="textlink" data-link></button>
      <div class="padask" data-ask hidden><button type="button" class="btn danger" data-yes></button><button type="button" class="btn ghost" data-no></button></div>
    </div>`;
  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const dots = q('.dots'), keys = [...el.querySelectorAll<HTMLButtonElement>('[data-n],[data-del]')], bio = q<HTMLButtonElement>('[data-bio]');
  let code = '', busy = false, blocked = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const draw = () => {
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i < code.length));
    dots.setAttribute('aria-label', `${code.length} of ${CODE_LENGTH} numbers entered`);
  };
  const press = async (n: string) => {
    if (busy || blocked || code.length >= CODE_LENGTH) return;
    code += n;
    draw();
    if (code.length < CODE_LENGTH) return;
    busy = true;
    const full = code;
    try { await o.onCode(full); } finally { busy = false; code = ''; draw(); }
  };
  const del = () => { if (!busy) { code = code.slice(0, -1); draw(); } };

  const block = (on: boolean) => { blocked = on; keys.forEach((k) => { k.disabled = on; }); };

  const pad: Pad = {
    say(title, text, bad = false) {
      q('#padTitle').textContent = title;
      const t = q('.padtext');
      t.textContent = text;
      t.classList.toggle('bad', bad);
    },
    wait(ms, then) {
      clearInterval(timer);
      const end = Date.now() + ms;
      block(true);
      const tick = () => {
        const left = Math.min(ms, end - Date.now());
        if (left > 0) { pad.say('Too many wrong codes', `Try again in ${spoken(left)}.`, true); return; }
        clearInterval(timer);
        block(false);
        then();
      };
      tick();
      timer = setInterval(tick, 1000);
    },
    ask(a) {
      const show = (asking: boolean) => {
        q('[data-pad]').hidden = asking;
        q('[data-link]').hidden = asking;
        q('[data-ask]').hidden = !asking;
      };
      const before = [q('#padTitle').textContent!, q('.padtext').textContent!, q('.padtext').classList.contains('bad')] as const;
      clearInterval(timer);
      pad.say(a.title, a.text);
      q('[data-yes]').textContent = a.yes;
      q('[data-no]').textContent = a.no;
      q('[data-yes]').onclick = a.onYes;
      q('[data-no]').onclick = () => {
        show(false);
        block(false);                             // onNo starts any wait again
        pad.say(...before);
        a.onNo();
      };
      show(true);
      el.focus();
    },
    close() {
      clearInterval(timer);
      document.removeEventListener('keydown', onKey, true);
      el.remove();
      if (open?.pad === pad) open = null;
      hide();
    },
  };
  // A keyboard connected to the phone works too, and never reaches the screen behind
  const onKey = (e: KeyboardEvent) => {
    if (/^\d$/.test(e.key)) void press(e.key);
    else if (e.key === 'Backspace') del();
    else if (e.key === 'Escape') cancelPad();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  keys.forEach((k) => k.addEventListener('click', () => (k.dataset.n ? void press(k.dataset.n) : del())));
  bio.style.visibility = o.biometric ? 'visible' : 'hidden';
  if (o.biometric) {
    bio.setAttribute('aria-label', `Use ${o.biometric.name}`);
    bio.addEventListener('click', () => o.biometric!.run());
  }
  q('[data-link]').textContent = o.link.label;
  q('[data-link]').addEventListener('click', () => o.link.run());
  document.addEventListener('keydown', onKey, true);

  pad.say(o.title, o.text);
  draw();
  document.body.append(el);
  open = { pad, onCancel: o.onCancel };
  hide();
  el.focus({ preventScroll: true });
  return pad;
}
