// Ask SikLo: the on-device assistant. The answer engine (lib/assistant.ts) replies
// at once from the person's own records and the health library, can say a topic another
// way, and opens sharing when asked. All of it is part of the app.
import { answerQuestion, MEDICAL_NOTE, SOURCE_LABEL, SUGGESTIONS, type Answer, type Basis, type Thread } from '@lib/assistant';
import { estimateUnsuitable } from '@lib/context';
import { buildCycleView, type CycleView } from '@lib/cycleView';
import { byId, esc, todayIso } from '@lib/dom';
import { ASSISTANT } from '@lib/features';
import { BASIS_FIL, OWN_LOGS_FIL, SOURCE_LABEL_FIL } from '@lib/filipino';
import { buildMemory, type Memory } from '@lib/memory';
import { redirect } from '@lib/router';
import { HOTLINES } from '@lib/safety';
import { openPerson, shareCalendar } from '@lib/shareSheets';
import { people } from '@lib/shareStore';
import { load } from '@lib/store';
import { mountTabbar } from '@lib/tabbar';
import { toast } from '@lib/toast';
import { loadTracking } from '@lib/tracking';
import { canListenPrivately, createListener, speak, stopSpeaking, type Listener } from '@lib/voice';

const BASIS: Record<Basis, string> = {
  records: 'From your records',
  estimate: 'Estimate',
  library: 'General information',
  app: 'About SikLo',
};
const AGAIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-.6 4M20 4v7h-7"/></svg>';

/** The conversation is kept in memory only: it is gone when you leave this screen. */
export default function mount(signal: AbortSignal): void {
  if (!ASSISTANT) { redirect('home'); return; }   // turned off in lib/features.ts
  mountTabbar(byId('tabbar'));
  byId('promise').textContent = MEDICAL_NOTE;

  const list = byId('thread');
  const input = byId<HTMLTextAreaElement>('input');
  const sendBtn = byId<HTMLButtonElement>('sendBtn');
  const micBtn = byId<HTMLButtonElement>('micBtn');
  const heard = byId('heard');

  const saved = load();
  const today = todayIso();
  const tracking = loadTracking();
  const periods = saved?.periods ?? [];
  const view: CycleView | null = saved
    ? buildCycleView(periods, today, tracking.ovulation, { estimate: !estimateUnsuitable(saved.profile.life_stage) })
    : null;
  const memory: Memory | null = saved
    ? buildMemory({ periods, entries: tracking.entries, intimacy: tracking.intimacy, view, today })
    : null;
  let thread: Thread | undefined;

  const scroll = () => { list.scrollTop = list.scrollHeight; };
  const add = (el: HTMLElement) => { list.append(el); scroll(); return el; };
  const make = (className: string, html = '') => {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    return el;
  };

  // ---------- Conversation ----------
  function addYou(text: string): void {
    const el = make('msg you');
    el.textContent = text;
    add(el);
  }

  const chips = (questions: readonly string[]) => {
    const el = make('next', questions.map((q) => `<button type="button">${esc(q)}</button>`).join(''));
    el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (b) void ask(b.textContent ?? '');
    });
    return el;
  };

  function addSikLo(answer: Answer): void {
    const fil = answer.lang === 'fil';
    const labels = answer.crisis ? '' : answer.basis.map((b) => `<span class="${b}">${(fil ? BASIS_FIL : BASIS)[b]}</span>`).join('');
    const el = make(`msg siklo${answer.crisis ? ' crisis' : ''}`,
      (labels ? `<div class="basis">${labels}</div>` : '')
      + `<div class="said"${fil ? ' lang="fil"' : ''}>${esc(answer.text)}</div>`
      + (answer.crisis ? `<div class="call">${HOTLINES.filter((h) => answer.text.includes(h.numbers[0])).map((h) => `<a href="tel:${h.numbers[0].replace(/-/g, '')}">${fil ? 'Tawagan ang' : 'Call'} ${esc(h.numbers[0])}</a>`).join('')}</div>` : '')
      + (answer.personal.length ? `<div class="mine"><b>${fil ? OWN_LOGS_FIL : 'From your own logs'}</b>${answer.personal.map((l) => `<p>${esc(l)}</p>`).join('')}</div>` : '')
      + (answer.sources.length ? `<p class="src">${esc(answer.sources.join(' · '))}. ${esc(fil ? SOURCE_LABEL_FIL : SOURCE_LABEL)}</p>` : ''));
    if (answer.other) el.append(otherButton(el, answer.text, answer.other, AGAIN, 'Say it another way', 'Show the first answer'));
    if (answer.english && !answer.crisis) el.append(otherButton(el, answer.text, answer.english, '', 'Read in English', 'Basahin sa Filipino', ['fil', 'en']));
    if (answer.about.kind === 'app' && answer.about.what === 'sharing') el.append(sharing());
    add(el);
    if (answer.next.length && !answer.crisis) add(chips(answer.next));
  }

  /** Swaps an answer with the same answer in other words or another language, and back. */
  function otherButton(el: HTMLElement, first: string, second: string, icon: string, toSecond: string, toFirst: string, langs = ['en', 'en']): HTMLElement {
    const b = document.createElement('button');
    b.className = 'again';
    b.type = 'button';
    let swapped = false;
    const label = () => { b.innerHTML = `${swapped ? '' : icon}<span>${swapped ? toFirst : toSecond}</span>`; };
    label();
    b.addEventListener('click', () => {
      swapped = !swapped;
      const said = el.querySelector<HTMLElement>('.said')!;
      said.textContent = swapped ? second : first;
      said.lang = langs[Number(swapped)];
      label();
    });
    return b;
  }

  /** Opens the steps for sharing. Nothing is sent or stopped until the person confirms there. */
  function sharing(): HTMLElement {
    const el = make('acts', '<button class="btn" type="button">Share my calendar</button>'
      + people().map((p) => `<button class="btn ghost" type="button" data-id="${esc(p.id)}">Change or stop sharing with ${esc(p.name)}</button>`).join(''));
    el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      const p = people().find((x) => x.id === b?.dataset.id);
      if (p) openPerson(p, () => undefined);
      else if (b && !b.dataset.id) shareCalendar(() => undefined);
      else if (b) toast('You no longer share with them');
    });
    return el;
  }

  let busy = false;
  async function ask(question: string, spoken = false): Promise<void> {
    const text = question.trim();
    if (!text || busy) return;
    busy = true;
    stopSpeaking();
    list.querySelectorAll('.next').forEach((n) => n.remove());   // suggestions belong to the last answer only
    addYou(text);
    input.value = '';
    input.blur();            // closes the keyboard, so the whole answer can be read
    resize();
    refreshSend();

    const answer = answerQuestion(text, { view, memory, name: saved?.profile.name, periods, entries: tracking.entries, today, thread });
    thread = answer.thread;
    // The reply is ready at once; a short beat keeps it from flashing past. Anything urgent skips it.
    if (!answer.crisis && answer.kind !== 'safety') {
      const dots = add(make('thinking', '<i></i><i></i><i></i>'));
      await new Promise((r) => setTimeout(r, 320));
      dots.remove();
    }
    addSikLo(answer);
    // A long answer is read from its first line, with the question above it
    const you = [...list.querySelectorAll<HTMLElement>('.msg.you')].at(-1)!;
    list.scrollTop = Math.min(list.scrollHeight, you.offsetTop - list.offsetTop - 12);
    if (spoken) speak(answer.text, answer.lang);
    busy = false;
  }

  // ---------- Typing ----------
  const resize = () => {
    input.style.height = '44px';
    input.style.height = `${Math.min(120, input.scrollHeight)}px`;
  };
  const refreshSend = () => { sendBtn.disabled = !input.value.trim(); };
  input.addEventListener('input', () => { resize(); refreshSend(); });
  // While the keyboard covers part of the screen, the conversation takes the room
  // that is left and the tab bar steps aside. Read from the screen itself, because
  // the keyboard can be closed (Android's Back) without the field losing focus.
  const root = document.documentElement;
  const vv = window.visualViewport;
  let full = vv?.height ?? 0;
  const fitKeyboard = (h: number, layout = h) => {
    full = Math.max(full, layout, h);
    const up = document.activeElement === input && h < full * 0.8;
    root.classList.toggle('typing', up);
    root.style.setProperty('--vh', up ? `${h}px` : '100dvh');
    if (up) { window.scrollTo(0, 0); scroll(); }
  };
  vv?.addEventListener('resize', () => fitKeyboard(vv.height, window.innerHeight), { signal });
  // An iPhone also slides the page up to show the field, sometimes after the resize above.
  // The page already fits, so the slide only pushes the field under the clock: put it back.
  const holdStill = () => {
    if (root.classList.contains('typing') && (window.scrollY > 0 || (vv?.offsetTop ?? 0) > 0)) window.scrollTo(0, 0);
  };
  vv?.addEventListener('scroll', holdStill, { signal });
  window.addEventListener('scroll', holdStill, { signal });
  input.addEventListener('blur', () => { root.classList.remove('typing'); root.style.removeProperty('--vh'); });
  window.addEventListener('orientationchange', () => { full = 0; }, { signal });
  signal.addEventListener('abort', () => { root.classList.remove('typing'); root.style.removeProperty('--vh'); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void ask(input.value); }
  });
  // Sent as the finger lifts. An iPhone closes the keyboard first, which moves the
  // button from under the finger, and the click that should follow never comes.
  sendBtn.addEventListener('touchend', (e) => { e.preventDefault(); void ask(input.value); });
  sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
  sendBtn.addEventListener('click', () => void ask(input.value));

  // ---------- Opening ----------
  function open(): void {
    const name = saved?.profile.name ? `Hi ${saved.profile.name}. ` : 'Hi. ';
    const learned = memory?.patterns.length
      ? ` I found ${memory.patterns.length} pattern${memory.patterns.length === 1 ? '' : 's'} in your logs so far.` : '';
    const hello = make('msg siklo');
    hello.textContent = `${name}Ask me about your cycle, symptoms or anything you have logged, in English, Filipino or Taglish.${learned}`;
    add(hello);
    add(chips(SUGGESTIONS));
    list.scrollTop = 0;
  }
  open();

  byId('clearBtn').addEventListener('click', () => {
    stopSpeaking();
    thread = undefined;
    list.replaceChildren();
    open();
    toast('Conversation cleared');
  });

  // ---------- Voice, only where speech stays on the device ----------
  let listener: Listener | null = null;
  const hear = (t: string) => { heard.textContent = t; heard.hidden = !t; };
  void canListenPrivately().then((ok) => {
    if (!ok || signal.aborted) return;
    micBtn.hidden = false;
    listener = createListener({
      onQuestion: (q) => { hear(''); listener?.stop(); void ask(q, true); },
      onPartial: hear,
      onState: (s, detail) => {
        micBtn.classList.toggle('on', s === 'question');
        if (s === 'error') hear(detail === 'not-allowed' ? 'Allow the microphone in your settings to ask by voice.' : 'Listening stopped. Tap the microphone to try again.');
      },
    });
  });
  micBtn.addEventListener('click', () => {
    if (listener?.state === 'question') { listener.stop(); hear(''); }
    else { listener?.listenForQuestion(); hear('Listening. Speech stays on this device.'); }
  });
  signal.addEventListener('abort', () => { listener?.stop(); stopSpeaking(); });
}
