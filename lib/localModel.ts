/**
 * Optional on-device language model.
 *
 * SikLo answers every question without this: lib/assistant.ts works from the
 * library and the cycle calculations with no download at all. When a person
 * chooses to add the model file, they can ask for some of those answers to be
 * said another way.
 *
 * Everything runs in the page. The engine (llama.cpp built to WebAssembly) is
 * part of the app, so once the model file is on the device no connection is
 * used. Nothing the person types or logs is sent anywhere, with the model or
 * without it.
 *
 * What the model may not do:
 *   - see an urgent, medicine, pregnancy or crisis question; those are answered
 *     by lib/safety.ts and never reach it
 *   - work out a date or a number; it is handed finished notes
 *   - be shown unchecked; lib/grounding.ts drops any reply that leaves the notes
 */
import type { Wllama } from '@wllama/wllama';
import type { Answer } from './assistant';
import { groundedReply, sentences } from './grounding';
import { isNative } from './native';

/**
 * Whether the screen offers the model. The assistant is complete with this off.
 */
export const FULL_AI = true;

/** The one model SikLo has been tested with. Another file would need the same checks first. */
export const MODEL = {
  name: 'Qwen3 1.7B',
  file: 'Qwen3-1.7B-Q4_K_M.gguf',
  bytes: 1_107_409_472,
  /** Used only after the person agrees to the download; the file is stored and never fetched again. */
  url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf',
  host: 'huggingface.co',
} as const;

/** Prompt and reply together; the notes are capped to fit well inside it. */
export const CONTEXT_TOKENS = 2048;
const REPLY_TOKENS = 180;
const NOTES_CHARS = 2400;
/** Rewording is asked for with a tap and the full answer is already showing, so it can take a while. */
export const DEADLINE_MS = 90_000;
/** The file is about 1.1 GB and has to fit in memory with room to work. */
const MIN_MEMORY_GB = 4;

export type ModelStatus = 'unsupported' | 'absent' | 'saving' | 'saved' | 'starting' | 'ready' | 'failed';

let engine: Wllama | null = null;
let status: ModelStatus = 'absent';
let stopSaving: AbortController | null = null;

export const modelStatus = () => status;

/**
 * WebAssembly to run it, private file storage to keep it, and memory to hold it.
 * iPhones and iPads close a web view that uses this much memory, so the model is
 * not offered there; a native llama.cpp plugin would be needed.
 */
export function deviceCanRunModel(): boolean {
  if (!FULL_AI || typeof WebAssembly === 'undefined' || typeof navigator === 'undefined') return false;
  // The phone apps have no internet permission and leave the engine out; see README
  if (isNative()) return false;
  if (typeof navigator.storage?.getDirectory !== 'function') return false;
  const n = navigator as Navigator & { deviceMemory?: number };
  if (/iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1)) return false;
  return n.deviceMemory === undefined || n.deviceMemory >= MIN_MEMORY_GB;
}

const wasm = (name: string) => new URL(`/assets/wasm/${name}`, location.origin).href;

/** The engine is only fetched from the app's own files when the model is used. */
async function runtime(): Promise<Wllama> {
  if (engine) return engine;
  const { Wllama: Engine } = await import('@wllama/wllama');
  const made = new Engine({ default: wasm('wllama.wasm') }, { suppressNativeLog: true, allowOffline: true });
  // Without this the library would fetch its Safari build from a public CDN
  made.setCompat({ wasm: wasm('wllama-compat.wasm') });
  engine = made;
  return made;
}

/** Looks for a model saved on an earlier visit. */
export async function findSavedModel(): Promise<ModelStatus> {
  if (!deviceCanRunModel()) return (status = 'unsupported');
  if (status !== 'absent') return status;
  try {
    const root = await navigator.storage.getDirectory();
    let any = false;
    // Skip loading the engine at all for the many people who never add a model
    for await (const _ of (root as unknown as { keys(): AsyncIterable<string> }).keys()) { any = true; break; }
    if (any && (await (await runtime()).cacheManager.getSize(MODEL.file)) === MODEL.bytes) status = 'saved';
  } catch { /* nothing saved, or storage is blocked */ }
  return status;
}

export type SaveProblem = 'wrong_file' | 'no_space' | 'offline' | 'cancelled' | 'failed';
export type SaveResult = { ok: true } | { ok: false; problem: SaveProblem };

/** "GGUF", the first four bytes of any llama.cpp model. */
export const looksLikeModel = (head: Uint8Array) => head[0] === 0x47 && head[1] === 0x47 && head[2] === 0x55 && head[3] === 0x46;

async function save(source: ReadableStream<Uint8Array>, onProgress?: (fraction: number) => void): Promise<SaveResult> {
  status = 'saving';
  stopSaving = new AbortController();
  const { signal } = stopSaving;
  let done = 0, checked = false;
  let problem: SaveProblem | null = null;
  const watched = source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      if (signal.aborted) { problem = 'cancelled'; throw new Error('cancelled'); }
      if (!checked && chunk.length >= 4) {
        checked = true;
        if (!looksLikeModel(chunk)) { problem = 'wrong_file'; throw new Error('not a model'); }
      }
      done += chunk.length;
      onProgress?.(done / MODEL.bytes);
      out.enqueue(chunk);
    },
  }));
  const { cacheManager } = await runtime();
  try {
    // Ask the browser not to clear the file when space runs low; it may say no
    await navigator.storage.persist?.().catch(() => false);
    await cacheManager.write(MODEL.file, watched, { etag: 'siklo', originalSize: MODEL.bytes, originalURL: MODEL.url });
    if (done !== MODEL.bytes) { problem ??= 'failed'; throw new Error('incomplete'); }
    status = 'saved';
    return { ok: true };
  } catch (e) {
    await cacheManager.delete(MODEL.file).catch(() => undefined);
    status = 'absent';
    if (!problem && (e as Error)?.name === 'QuotaExceededError') problem = 'no_space';
    return { ok: false, problem: problem ?? 'failed' };
  } finally { stopSaving = null; }
}

async function roomFor(bytes: number): Promise<boolean> {
  const { quota, usage } = await navigator.storage.estimate().catch(() => ({ quota: undefined, usage: undefined }));
  return quota === undefined || quota - (usage ?? 0) > bytes * 1.05;
}

/** Copies a model file the person already has. Uses no connection. */
export async function saveFromFile(file: File, onProgress?: (fraction: number) => void): Promise<SaveResult> {
  if (!deviceCanRunModel()) return { ok: false, problem: 'failed' };
  if (file.size !== MODEL.bytes) return { ok: false, problem: 'wrong_file' };
  if (!(await roomFor(MODEL.bytes))) return { ok: false, problem: 'no_space' };
  return save(file.stream() as ReadableStream<Uint8Array>, onProgress);
}

/**
 * Fetches the model once. Only ever called from a button that says how big it
 * is and where it comes from. The request carries nothing about the person.
 */
export async function saveFromInternet(onProgress?: (fraction: number) => void): Promise<SaveResult> {
  if (!deviceCanRunModel()) return { ok: false, problem: 'failed' };
  if (!(await roomFor(MODEL.bytes))) return { ok: false, problem: 'no_space' };
  let res: Response;
  try {
    res = await fetch(MODEL.url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch { return { ok: false, problem: 'offline' }; }
  if (!res.ok || !res.body) return { ok: false, problem: 'failed' };
  return save(res.body, onProgress);
}

export const cancelSaving = () => stopSaving?.abort();

/** Starts the saved model. Takes from a few seconds to about a minute. */
export async function startModel(): Promise<boolean> {
  if (status === 'ready') return true;
  if (status !== 'saved' && status !== 'failed') return false;
  status = 'starting';
  try {
    const w = await runtime();
    const file = await w.cacheManager.open(MODEL.file);
    if (!file) { status = 'absent'; return false; }
    await w.loadModel([file], { n_ctx: CONTEXT_TOKENS });
    status = 'ready';
    return true;
  } catch {
    await engine?.exit().catch(() => undefined);
    engine = null;
    status = 'failed';
    return false;
  }
}

/** Deletes the model file. The assistant carries on without it. */
export async function removeModel(): Promise<void> {
  const w = await runtime();
  await w.cacheManager.delete(MODEL.file).catch(() => undefined);
  await w.exit().catch(() => undefined);
  engine = null;
  status = 'absent';
}

export const SYSTEM = [
  'You are SikLo, a warm and careful menstrual health companion inside a period tracking app.',
  'Answer the QUESTION in 2 to 4 short sentences, speaking to the person as "you".',
  'Use only what is written in NOTES. Keep every date and number exactly as written. If the notes say something is an estimate, say so.',
  'Never say what condition someone has. Never name a medicine.',
].join('\n');

/** The only things the model is told: the engine's answer, and the logged lines that go with it. */
export function notesFor(answer: Pick<Answer, 'text' | 'personal'>): string[] {
  const all = [...sentences(answer.text), ...answer.personal.map((l) => `From your log: ${l}`)];
  const kept: string[] = [];
  let used = 0;
  for (const n of all) {
    used += n.length;
    if (used > NOTES_CHARS) break;
    kept.push(n);
  }
  return kept;
}

export const promptFor = (question: string, notes: readonly string[]) =>
  `QUESTION: ${question.trim()}\n\nNOTES:\n${notes.map((n) => `- ${n}`).join('\n')}`;

/** Which answers may be reworded: never safety, and never lists of dates. */
export const mayReword = (a: Pick<Answer, 'kind' | 'crisis' | 'reword'>) =>
  a.reword && !a.crisis && (a.kind === 'library' || a.kind === 'cycle');

/**
 * The answer in the model's words, or null to keep the engine's: when the model
 * is not running, took too long, or wrote something the notes do not support.
 * It is only ever called after the engine's answer is on the screen.
 */
export async function reword(question: string, answer: Answer, signal?: AbortSignal): Promise<string | null> {
  if (status !== 'ready' || !engine || !mayReword(answer)) return null;
  const notes = notesFor(answer);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), DEADLINE_MS);
  const quit = () => stop.abort();
  signal?.addEventListener('abort', quit, { once: true });
  try {
    const out = await engine.createChatCompletion({
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: promptFor(question, notes) }],
      temperature: 0.2, top_p: 0.9, max_tokens: REPLY_TOKENS,
      chat_template_kwargs: { enable_thinking: false },
      abortSignal: stop.signal,
    });
    return groundedReply(out.choices[0]?.message.content ?? undefined, question, notes);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', quit);
  }
}
