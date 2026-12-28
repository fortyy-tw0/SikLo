/** On this device: who the person shares with, and calendars others shared with them. */
import { todayIso } from './dom';
import { announceSave } from './saved';
import { expired, isShared, SHARE_KEY, type Choice, type Link, type Shared } from './share';

/** Someone the person shares with. */
export interface Person extends Choice, Link {
  name: string;
  code: string;
  key: string;
  token: string;
  /** When they were last sent dates (ISO), and what those were. */
  sent: string;
  was: string;
}
/** A calendar someone shared with this device. */
export interface Received { id: string; key: string; shared: Shared }
/** Sharing that stopped here and still has to stop at the service. */
export interface Ending { id: string; token: string }
interface Saved { people: Person[]; received: Received[]; ending: Ending[] }

const isHex = (v: unknown, bytes: number): v is string => typeof v === 'string' && v.length === bytes * 2 && /^[0-9a-f]+$/.test(v);
const isPerson = (p: Partial<Person> | null): p is Person =>
  !!p && isHex(p.id, 16) && isHex(p.secret, 16) && isHex(p.key, 32) && isHex(p.token, 32) &&
  [p.name, p.from, p.as, p.code, p.sent, p.was].every((v) => typeof v === 'string');

function read(): Saved {
  let v: Partial<Saved> | null = null;
  try { v = JSON.parse(localStorage.getItem(SHARE_KEY) ?? 'null') as Partial<Saved> | null; } catch { /* unreadable: start empty */ }
  const list = <T>(x: T[] | undefined) => (Array.isArray(x) ? x : []);
  return { people: list(v?.people).filter(isPerson), received: list(v?.received).filter((r) => isShared(r?.shared)), ending: list(v?.ending) };
}

function write(change: Partial<Saved>): boolean {
  const v = { ...read(), ...change };
  try {
    if (v.people.length || v.received.length || v.ending.length) localStorage.setItem(SHARE_KEY, JSON.stringify(v));
    else localStorage.removeItem(SHARE_KEY);
  } catch {
    return false;
  }
  announceSave();
  return true;
}

export const people = (): Person[] => read().people;
export function keepPerson(p: Person): boolean {
  const list = people(), at = list.findIndex((x) => x.id === p.id);
  if (at === -1) list.push(p); else list[at] = p;
  return write({ people: list });
}
export function forgetPerson(id: string): boolean {
  const v = read(), p = v.people.find((x) => x.id === id);
  return write({ people: v.people.filter((x) => x !== p), ending: p ? [...v.ending, { id, token: p.token }] : v.ending });
}
/** From a backup, so a new phone carries on with the same links. */
export const bringBack = (list: unknown): boolean => {
  const old = Array.isArray(list) ? (list as Person[]).filter(isPerson) : [], now = people();
  return !old.length || write({ people: [...now, ...old.filter((p) => !now.some((x) => x.id === p.id))] });
};

export const ending = (): Ending[] => read().ending;
export const ended = (id: string): boolean => write({ ending: ending().filter((e) => e.id !== id) });
/** When everything is deleted here: only what is needed to stop the sharing stays, until that is done. */
export function endAll(): void {
  const v = read();
  write({ people: [], received: [], ending: [...v.ending, ...v.people.map(({ id, token }) => ({ id, token }))] });
}

/** The one last looked at first. Drops those without an update for a long time. */
export function received(): Received[] {
  const all = read().received, today = todayIso();
  const live = all.filter((r) => !expired(r.shared, today));
  if (live.length < all.length) write({ received: live });
  return live;
}
/** Also moves it to the front, which is the one the widget shows. */
export const showFirst = (r: Received): boolean => write({ received: [r, ...read().received.filter((x) => x.id !== r.id)] });
/** New dates for one already here, in its place. */
export const updateReceived = (r: Received): boolean => write({ received: read().received.map((x) => (x.id === r.id ? r : x)) });
export const forgetReceived = (id: string): boolean => write({ received: read().received.filter((r) => r.id !== id) });
