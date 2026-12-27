/**
 * Speaking to SikLo and SikLo speaking back.
 *
 * Wake phrase: while listening is on, anything the microphone hears is checked
 * for "Hey SikLo". When it matches, whatever follows in the same breath is
 * treated as the question; if nothing follows, SikLo waits for the next phrase.
 *
 * Private or not at all: most browsers send speech to their own servers to be
 * recognised. SikLo promises that questions stay on the device, so listening is
 * only offered where the browser confirms it can recognise speech on the device
 * (`canListenPrivately`). Everywhere else the microphone is left out. Replies are
 * read out only with a voice installed on the device.
 */
import { isNative } from './native';

export type ListenState = 'off' | 'waiting' | 'question' | 'error';

/** "Hey SikLo", and the ways speech engines usually mishear it. */
const WAKE = [
  'hey siklo', 'hey sik lo', 'hey cycle', 'hey sicklo', 'hey ciclo', 'hey siclo', 'hey sikhlo',
  'hi siklo', 'hi sik lo', 'hey sik low', 'hey seek low', 'hey sicko', 'hey psyclo', 'hey cyclo',
  'okay siklo', 'ok siklo', 'hoy siklo',
];

const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Finds the wake phrase in what was heard.
 * Returns the question that followed it ('' when the phrase ended the sentence),
 * or null when the wake phrase was not said.
 */
export function matchWake(heard: string): string | null {
  const said = tidy(heard);
  for (const phrase of WAKE) {
    const at = said.indexOf(phrase);
    if (at === -1) continue;
    // Only count it at the start of a sentence, not buried mid-conversation
    if (at > 12) continue;
    return said.slice(at + phrase.length).replace(/^[\s,.]+/, '').trim();
  }
  return null;
}

type Ctor = new () => SpeechRecognitionLike;
interface SpeechRecognitionLike extends EventTarget {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  processLocally?: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const recognitionCtor = (): Ctor | null => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const LANGS = ['en-PH', 'en-US'];
let listenLang: string | null = null;

/** Whether speech can be recognised without audio leaving the device. Asked, never assumed. */
export async function canListenPrivately(): Promise<boolean> {
  if (isNative()) return false;   // phone web views do not offer it, and some fail badly when asked
  const ctor = recognitionCtor() as (Ctor & { available?(o: { langs: string[]; processLocally: boolean }): Promise<string> }) | null;
  if (!ctor || typeof ctor.available !== 'function' || !('processLocally' in ctor.prototype)) return false;
  for (const lang of LANGS) {
    try {
      if ((await ctor.available({ langs: [lang], processLocally: true })) === 'available') { listenLang = lang; return true; }
    } catch { /* not this one */ }
  }
  return false;
}
export const canSpeak = () => typeof speechSynthesis !== 'undefined';

export interface Listener {
  /** Wait for "Hey SikLo". */
  listenForWake(): void;
  /** Capture one question now, without the wake phrase. */
  listenForQuestion(): void;
  stop(): void;
  readonly state: ListenState;
}

export interface ListenerOptions {
  onQuestion(question: string): void;
  /** The wake phrase was heard; a question may follow. */
  onWake?(): void;
  /** Live text while someone is speaking. */
  onPartial?(text: string): void;
  onState?(state: ListenState, detail?: string): void;
}

/** Microphone control, or null unless `canListenPrivately` has said yes. */
export function createListener(opts: ListenerOptions): Listener | null {
  const available = recognitionCtor();
  if (!available || !listenLang) return null;
  const lang = listenLang;
  const Recognition: Ctor = available; // hoisted helpers below need the non-null type

  let mode: 'wake' | 'question' | 'off' = 'off';
  let state: ListenState = 'off';
  let recognition: SpeechRecognitionLike | null = null;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;

  const setState = (s: ListenState, detail?: string) => {
    state = s;
    opts.onState?.(s, detail);
  };

  function build(): SpeechRecognitionLike {
    const r = new Recognition();
    r.lang = lang;
    r.processLocally = true;   // never the browser maker's servers
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      let finalText = '';
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const alt = e.results[i][0];
        if (e.results[i].isFinal) finalText += alt.transcript;
        else partial += alt.transcript;
      }
      const text = (finalText || partial).trim();
      if (!text) return;

      if (mode === 'wake') {
        const after = matchWake(text);
        if (after === null) { opts.onPartial?.(''); return; }
        if (after) { handleQuestion(after); return; }
        // Heard "Hey SikLo" on its own: listen for what comes next
        mode = 'question';
        opts.onWake?.();
        setState('question');
        opts.onPartial?.('');
        return;
      }
      opts.onPartial?.(text);
      if (finalText.trim()) handleQuestion(finalText.trim());
      else {
        // Someone paused mid-sentence; take what we have shortly
        clearTimeout(quietTimer);
        quietTimer = setTimeout(() => handleQuestion(text), 1400);
      }
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // ordinary, the restart handles it
      stop();
      setState('error', e.error === 'not-allowed' ? 'not-allowed' : e.error);
    };
    r.onend = () => {
      // Browsers stop listening on their own; start again while the user wants it on
      if (mode !== 'off') { try { r.start(); } catch { /* already starting */ } }
    };
    return r;
  }

  function handleQuestion(question: string): void {
    clearTimeout(quietTimer);
    opts.onPartial?.('');
    mode = 'wake';
    setState('waiting');
    opts.onQuestion(question);
  }

  function run(next: 'wake' | 'question'): void {
    mode = next;
    recognition ??= build();
    try { recognition.start(); } catch { /* already running */ }
    setState(next === 'wake' ? 'waiting' : 'question');
  }

  function stop(): void {
    clearTimeout(quietTimer);
    mode = 'off';
    recognition?.abort();
    recognition = null;
    setState('off');
  }

  return {
    listenForWake: () => run('wake'),
    listenForQuestion: () => run('question'),
    stop,
    get state() { return state; },
  };
}

/** Read a reply out loud, using a voice already on the device. */
export function speak(text: string, lang: 'en' | 'fil' = 'en'): void {
  if (!canSpeak()) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\s+/g, ' ').trim());
    u.rate = 1;
    u.pitch = 1;
    // Some browsers also list voices that send the text to a server to be spoken
    const local = speechSynthesis.getVoices().filter((v) => v.localService);
    const philippine = local.find((v) => v.lang.replace('_', '-') === 'en-PH');
    // Any other English voice would garble Filipino, so without a fitting one it stays quiet
    const voice = lang === 'fil' ? local.find((v) => /^(fil|tl)\b/i.test(v.lang)) ?? philippine
      : philippine ?? local.find((v) => v.lang.startsWith('en'));
    if (!voice) return;
    u.voice = voice;
    speechSynthesis.speak(u);
  } catch { /* speaking is a nicety; never let it break the answer */ }
}

export const stopSpeaking = () => { try { speechSynthesis?.cancel(); } catch { /* ignore */ } };
