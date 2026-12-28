import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, parseDate, toISO } from './cycle';
import { buildCycleView } from './cycleView';
import { buildShared, expired, findLink, fingerprint, isShared, KEEP_DAYS, makeLink, markOn, newCode, newId, openLink, readCode, ShareError, showCode, stageOn, tidyName, type Choice } from './share';
import { insight, message, statusOn, waysToHelp, widgetPlan } from './shareWords';
import type { Period } from './types';

const period = (start_date: string, end_date: string | null): Period => ({ start_date, end_date, kind: 'period', end_state: end_date ? 'ended' : 'unknown', flow_level: null });
/** Four starts 28 days apart, five-day periods. The current cycle starts on March 26. */
const PERIODS = ['2026-01-01', '2026-01-29', '2026-02-26', '2026-03-26'].map((s) => period(s, toISO(addDays(parseDate(s), 4))));
const MADE = '2026-04-02T08:00:00.000Z', TODAY = '2026-04-02';
const view = buildCycleView(PERIODS, TODAY, null)!;
const choice: Choice = { from: 'Ana', as: 'partner', phase: true, fertile: false, widget: true };
const shared = buildShared(view, choice, MADE);
const problem = (p: string) => (e: unknown) => e instanceof ShareError && e.problem === p;

test('a link opens with its code, from inside the whole message', async () => {
  const id = newId(), code = newCode();
  const link = await makeLink(shared, id, code);
  assert.ok(link.startsWith('https://siklo-ph.vercel.app/#share='));
  assert.ok(link.length < 700, `${link.length} characters`);
  const found = findLink(message('Ana', link));
  assert.equal(found.id, id);
  assert.deepEqual(await openLink(found, readCode(` ${showCode(code).toLowerCase()} `)!, TODAY), shared);
});

test('the dates cannot be read from the link', async () => {
  const link = await makeLink(shared, newId(), 'ABCD2345');
  const inside = Buffer.from(link.split('#share=')[1], 'base64url').toString('latin1');
  for (const secret of ['Ana', '2026', 'partner', 'ABCD']) assert.ok(!inside.includes(secret), secret);
});

test('a wrong code, a changed link and other text are refused', async () => {
  const link = await makeLink(shared, newId(), 'ABCD2345');
  await assert.rejects(openLink(findLink(link), 'ABCD2346', TODAY), problem('code'));
  const swap = link.replace(/.{3}$/, (x) => (x === 'AAA' ? 'BBB' : 'AAA'));
  await assert.rejects(openLink(findLink(swap), 'ABCD2345', TODAY), problem('code'));
  const bytes = Buffer.from(link.split('#share=')[1], 'base64url');
  bytes[2] ^= 1;                                  // whose calendar it updates is protected too
  await assert.rejects(openLink(findLink(`#share=${bytes.toString('base64url')}`), 'ABCD2345', TODAY), problem('code'));
  bytes[0] = 9;
  assert.throws(() => findLink(`#share=${bytes.toString('base64url')}`), problem('newer'));
  for (const text of ['', 'hello', '#share=', '#share=abc', `#share=${'A'.repeat(9000)}`]) assert.throws(() => findLink(text), problem('not_share'));
});

test('an old link is refused, and a kept one ends after its last day', async () => {
  const link = await makeLink(shared, newId(), 'ABCD2345');
  const last = toISO(addDays(parseDate(TODAY), KEEP_DAYS));
  assert.equal(expired(shared, last), false);
  await assert.rejects(openLink(findLink(link), 'ABCD2345', toISO(addDays(parseDate(last), 1))), problem('expired'));
});

test('codes avoid look-alikes and fit what people type', () => {
  for (let i = 0; i < 200; i++) assert.match(newCode(), /^[A-HJKMNP-Z2-9]{8}$/);
  assert.equal(readCode('abcd 2345'), 'ABCD2345');
  assert.equal(readCode('abcd'), null);
});

test('only what was chosen is included', () => {
  assert.deepEqual(Object.keys(shared).sort(), ['as', 'days', 'fertile', 'from', 'made', 'next', 'phase', 'start', 'usual', 'widget']);
  assert.equal(shared.fertile, null);
  const text = JSON.stringify(shared);
  for (const old of ['2026-01', '2026-02']) assert.ok(!text.includes(old), 'past cycles stay out');
  assert.ok(buildShared(view, { ...choice, fertile: true }, MADE).fertile);
});

test('with estimates off, the link looks the same as too few cycles', () => {
  const off = buildShared(buildCycleView(PERIODS, TODAY, null, { estimate: false })!, { ...choice, fertile: true }, MADE);
  assert.equal(off.next, null);
  assert.equal(off.fertile, null);
  assert.equal(statusOn(off, TODAY).title, 'No estimate yet');
});

test('days move through the cycle, and never say late', () => {
  assert.equal(stageOn(shared, '2026-03-26'), 'period');
  assert.equal(stageOn(shared, '2026-03-30'), 'period');
  assert.equal(stageOn(shared, '2026-03-31'), 'between');
  assert.equal(stageOn(shared, toISO(addDays(parseDate(shared.next!.from), -1))), 'soon');
  assert.equal(stageOn(shared, shared.next!.from), 'now');
  assert.equal(stageOn(shared, shared.next!.to), 'now');
  const after = toISO(addDays(parseDate(shared.next!.to), 1));
  assert.equal(stageOn(shared, after), 'passed');
  for (let d = '2026-03-26'; d < '2026-05-17'; d = toISO(addDays(parseDate(d), 1))) {
    const { title, detail, stage } = statusOn(shared, d);
    assert.doesNotMatch(`${title} ${detail} ${insight(stage)} ${waysToHelp(shared, stage)}`, /\blate\b|overdue|missed|pregnan|safe/i);
  }
  assert.equal(statusOn(shared, '2026-04-02').title, 'Period in about 21 days');
});

test('the grid marks the period, the estimate and, when shared, fertile days', () => {
  assert.equal(markOn(shared, '2026-03-26'), 'period');
  assert.equal(markOn(shared, '2026-04-02'), null);
  assert.equal(markOn(shared, shared.next!.likely), 'expected');
  const f = buildShared(view, { ...choice, fertile: true }, MADE);
  assert.equal(markOn(f, f.fertile!.from), 'fertile');
  assert.equal(markOn(shared, f.fertile!.from), null);
});

test('the widget has words for every day, only when allowed, and never the fertile estimate', () => {
  const f = buildShared(view, { ...choice, fertile: true }, MADE);
  const plan = widgetPlan(f, TODAY)!;
  assert.equal(plan.days.length, KEEP_DAYS + 1);
  assert.equal(plan.days[0].t, 'Period in about 21 days');
  assert.doesNotMatch(JSON.stringify(plan), /fertile|ovulat/i);
  assert.equal(widgetPlan({ ...f, widget: false }, TODAY), null);
});

test('a new link is suggested when a date changes, not as days go by', () => {
  const was = fingerprint(view, PERIODS, choice);
  const tomorrow = buildCycleView(PERIODS, '2026-04-10', null)!;
  assert.equal(fingerprint(tomorrow, PERIODS, choice), was);
  const more = [...PERIODS, period('2026-04-22', null)];
  assert.notEqual(fingerprint(buildCycleView(more, '2026-04-22', null)!, more, choice), was);
});

test('what comes in is checked before it is kept', () => {
  assert.ok(isShared(shared));
  const bad: object[] = [{ from: '' }, { from: 'x'.repeat(31) }, { as: 'boss' }, { start: '2026-02-31' }, { days: 0 }, { days: 1e9 }, { usual: 2.5 }, { made: 'soon' },
    { next: { from: '2026-05-01', likely: '2026-04-01', to: '2026-05-02' } }, { next: { from: '2026-04-20', likely: '2026-04-23', to: '2030-04-26' } }, { fertile: {} }, { widget: 'yes' }];
  for (const change of bad) assert.equal(isShared({ ...shared, ...change }), false, JSON.stringify(change));
  assert.equal(isShared(null), false);
  assert.equal(tidyName('  Ana\n\u202e  Cruz '), 'Ana Cruz');
});
