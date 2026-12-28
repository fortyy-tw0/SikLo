/**
 * What the person who receives a calendar reads: where things are today, what that time
 * can be like, and ways to be useful, which depend on who they are to the person sharing.
 *
 * Names are used instead of "she" or "he". Nothing here says how the person feels, only
 * what is common, and nothing suggests explaining their mood with the cycle.
 */
import { addDays, diffDays, parseDate, toISO } from './cycle';
import { cycleDayOf } from './cycleView';
import { stageOn, type Relationship, type Shared, type Stage } from './share';

export const WHO: Record<Relationship, { label: string; detail: string }> = {
  partner: { label: 'My partner', detail: 'Girlfriend, boyfriend, wife, husband, spouse' },
  parent: { label: 'My parent or guardian', detail: 'Or another adult who looks after me' },
  sibling: { label: 'My sibling', detail: 'Or a cousin, or someone I live with' },
  friend: { label: 'My friend', detail: 'Someone close to me' },
  other: { label: 'Someone else', detail: 'Anyone else I trust' },
};

const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export const fmtRange = (a: string, b: string): string =>
  a === b ? fmt(a) : a.slice(0, 7) === b.slice(0, 7) ? `${fmt(a)}\u2013${Number(b.slice(8))}` : `${fmt(a)} \u2013 ${fmt(b)}`;

export interface Status { stage: Stage; title: string; detail: string }

/** The one line at the top of the screen and on the widget. */
export function statusOn(s: Shared, date: string): Status {
  const stage = stageOn(s, date);
  const range = s.next ? `Estimate: ${fmtRange(s.next.from, s.next.to)}` : '';
  switch (stage) {
    case 'period': return { stage, title: `Day ${cycleDayOf(s.start, date)} of the period`, detail: s.next ? `Next one: ${fmtRange(s.next.from, s.next.to)}` : 'No estimate for the next one yet' };
    case 'unknown': return { stage, title: 'No estimate yet', detail: 'It needs a few recorded cycles first' };
    case 'passed': return { stage, title: 'No newer dates yet', detail: 'The last estimate has passed' };
    case 'now': return { stage, title: 'Period may start any day', detail: range };
    default: {
      const n = diffDays(parseDate(date), parseDate(s.next!.likely));
      return { stage, title: `Period in about ${n} day${n === 1 ? '' : 's'}`, detail: range };
    }
  }
}

/** What this time can be like. Shown only when the person chose to share it. */
export function insight(stage: Stage): string | null {
  switch (stage) {
    case 'period': return 'Cramps, tiredness and low energy are common in the first days, and often ease after that. Some people hardly notice it.';
    case 'between': return 'Many people have their usual energy at this time of the cycle.';
    case 'soon':
    case 'now': return 'Before a period, some people feel bloated, sore, tired or low. Others do not, and it can differ from month to month.';
    default: return null;
  }
}

/** Small, practical things. Never a reason to guess how someone feels. */
export function waysToHelp(s: Shared, stage: Stage): string[] {
  const n = s.from;
  const before = stage === 'soon' || stage === 'now';
  if (s.as === 'partner') {
    if (stage === 'period') return ['Ask what would help today: company, quiet, food or something warm for cramps.', 'Take over a chore without being asked.', 'Plans and sex can wait whenever that is what ' + n + ' wants.'];
    if (before) return [`Check that ${n} has enough pads, or whatever they use.`, `If ${n} seems upset, ask what happened. Do not put it down to the cycle.`, 'Keep the next few days easy to change.'];
    if (stage === 'between') return [`A good time to ask ${n} what helped last time, and what did not.`];
  } else if (s.as === 'parent') {
    if (stage === 'period') return ['Keep pads and something warm for cramps within reach.', `Ask ${n} how today is going, and let them decide about school or activities where you can.`];
    if (before) return ['Check that there are supplies at home, without making it a big talk.'];
    if (stage === 'between') return [`If ${n} ever mentions very heavy bleeding or strong pain, help arrange a check-up.`];
  } else {
    if (stage === 'period') return ['A kind message goes a long way.', `Ask ${n} before changing plans for them.`];
    if (before) return ['Keep a spare pad in your bag.'];
    if (stage === 'between') return ['Nothing to do now. It is enough to know.'];
  }
  return [];
}

/** The message that carries the link. */
export const message = (from: string, link: string): string =>
  `${from} shared a SikLo calendar with you. Open the link, or paste this whole message into the SikLo app. Ask ${from} for the code. The link stays the same.\n\n${link}`;

// ---------- Home Screen widget ----------
export interface WidgetDay { d: string; t: string; s: string }
/** Each update brings the next stretch. */
const PLAN_DAYS = 45;
export interface WidgetPlan { name: string; days: WidgetDay[] }

/**
 * The widget cannot run SikLo's code, so it gets its words for every day in advance and
 * only picks today's. The fertile estimate is never among them.
 */
export function widgetPlan(s: Shared, today: string): WidgetPlan | null {
  if (!s.widget) return null;
  const days: WidgetDay[] = [];
  for (let i = 0; i <= PLAN_DAYS; i++) {
    const d = toISO(addDays(parseDate(today), i));
    const { title, detail } = statusOn(s, d);
    days.push({ d, t: title, s: detail });
  }
  return { name: s.from, days };
}
