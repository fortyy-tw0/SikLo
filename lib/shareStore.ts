/** On this device: who the person shares with, and calendars others shared with them. */
import { todayIso } from './dom';
import { announceSave } from './saved';
import { expired, isShared, SHARE_KEY, type Choice, type Shared } from './share';

/** Someone the person shares with. The code is kept so a new link opens with the same one. */
export interface Person extends Choice { id: string; name: string; code: string; sent: string; was: string }
/** A calendar someone shared with this device. */
export interface Received { id: string; code: string; shared: Shared }
interface Saved { people: Person[]; received: Received[] }

function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(SHARE_KEY) ?? 'null') as Partial<Saved> | null;
    return {
      people: Array.isArray(v?.people) ? v.people : [],
      received: Array.isArray(v?.received) ? v.received.filter((r) => isShared(r?.shared)) : [],
    };
  } catch {
    return { people: [], received: [] };
  }
}

function write(v: Saved): boolean {
  try {
    if (v.people.length || v.received.length) localStorage.setItem(SHARE_KEY, JSON.stringify(v));
    else localStorage.removeItem(SHARE_KEY);
  } catch {
    return false;
  }
  announceSave();
  return true;
}

export const people = (): Person[] => read().people;
export function keepPerson(p: Person): boolean {
  const v = read(), at = v.people.findIndex((x) => x.id === p.id);
  if (at === -1) v.people.push(p); else v.people[at] = p;
  return write(v);
}
export const forgetPerson = (id: string): boolean => { const v = read(); return write({ ...v, people: v.people.filter((p) => p.id !== id) }); };

/** The one last looked at first. Drops those past their last day. */
export function received(): Received[] {
  const v = read(), today = todayIso();
  const live = v.received.filter((r) => !expired(r.shared, today));
  if (live.length < v.received.length) write({ ...v, received: live });
  return live;
}
/** Also moves it to the front, which is the one the widget shows. */
export const keepReceived = (r: Received): boolean => { const v = read(); return write({ ...v, received: [r, ...v.received.filter((x) => x.id !== r.id)] }); };
export const forgetReceived = (id: string): boolean => { const v = read(); return write({ ...v, received: v.received.filter((r) => r.id !== id) }); };
