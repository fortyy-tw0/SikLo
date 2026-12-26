// Insights: what the logs suggest, grouped by what it is for. Never a diagnosis.
import { estimateUnsuitable } from '@lib/context';
import { averageCycle, averagePeriod, buildCycleView, TYPICAL_CYCLE, variation, type CycleView } from '@lib/cycleView';
import { byId, esc, todayIso } from '@lib/dom';
import { ASSISTANT } from '@lib/features';
import { buildInsights, NOT_A_DIAGNOSIS, type Insight } from '@lib/insights';
import { load } from '@lib/store';
import { mountTabbar } from '@lib/tabbar';
import { loadTracking } from '@lib/tracking';

const GROUPS: { tone: Insight['tone']; heading: string }[] = [
  { tone: 'expect', heading: 'What to expect' },
  { tone: 'pattern', heading: 'What your log shows' },
  { tone: 'raise', heading: 'Worth mentioning to a professional' },
];

const WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 8v5M12 16.5h.01"/><circle cx="12" cy="12" r="9"/></svg>';

export default function mount(_signal: AbortSignal): void {
  // The link to Ask SikLo goes while the assistant is off (lib/features.ts)
  if (!ASSISTANT) document.querySelector<HTMLElement>('a.ask')?.remove();
  const saved = load();
  if (!saved) { location.reload(); return; }
  mountTabbar(byId('tabbar'));
  byId('disclaimerText').textContent = NOT_A_DIAGNOSIS;

  const today = todayIso();
  const tracking = loadTracking();
  const view = buildCycleView(saved.periods, today, tracking.ovulation, {
    estimate: !estimateUnsuitable(saved.profile.life_stage),
  });
  const insights = buildInsights({ view, entries: tracking.entries, intimacy: tracking.intimacy, today });

  if (view) renderTrends(view);

  if (!insights.length) {
    byId('sections').innerHTML = `
      <div class="card empty">
        <p class="t">Nothing to show yet</p>
        <p>Add the start date of a recent period and SikLo can begin describing your cycle. Estimates follow once three complete cycles are recorded.</p>
      </div>`;
    return;
  }

  byId('sections').innerHTML = GROUPS.map(({ tone, heading }) => {
    const group = insights.filter((i) => i.tone === tone);
    if (!group.length) return '';
    const count = tone === 'raise' ? `<span class="count">${group.length}</span>` : '';
    return `<h2>${heading}${count}</h2>` + group.map((i) => `
      <article class="card ${tone}">
        <p class="t">${tone === 'raise' ? WARN : ''}<span>${esc(i.title)}</span></p>
        <p>${esc(i.body)}</p>
      </article>`).join('');
  }).join('');
  // Things put aside on Today to bring to a check-up
  const kept = view?.flags.filter((f) => tracking.reported.includes(f.key)) ?? [];
  if (kept.length) {
    byId('sections').insertAdjacentHTML('beforeend', '<h2>Saved for your check-up</h2>' + kept.map((f) => `
      <article class="card raise"><p class="t">${WARN}<span>${esc(f.title)}</span></p><p>${esc(f.text)}</p></article>`).join(''));
  }
}

/** Recorded cycle lengths only; nothing here is an estimate. */
function renderTrends(v: CycleView): void {
  const n = v.cycles.length;
  if (!n) return;
  byId('trends').hidden = false;
  const stat = (label: string, value: number | null, prefix = '') =>
    `<div class="card stat"><div class="v">${value === null ? '–' : `${prefix}${value}<small>${value === 1 ? 'day' : 'days'}</small>`}</div><div class="k">${label}</div></div>`;
  byId('trendStats').innerHTML = stat('Average cycle', averageCycle(v)) + stat('Average period', averagePeriod(v)) + stat('Variation', variation(v), '±');
  byId('trendLabel').textContent = n === 1 ? 'Your last complete cycle' : `Your last ${n} complete cycles`;
  const [lo, hi] = [Math.min(...v.cycles), Math.max(...v.cycles)];
  byId('rangeTxt').textContent = lo === hi ? `${lo} days` : `${lo}–${hi} days`;

  // Measured from 14 days, because no complete cycle is shorter and the differences are what matter
  const [from, to, height] = [14, 44, 84];
  const y = (d: number) => ((Math.min(Math.max(d, from), to) - from) / (to - from)) * height;
  const out = (d: number) => d < TYPICAL_CYCLE[0] || d > TYPICAL_CYCLE[1];
  byId('bars').innerHTML = `<div class="band" style="bottom:${y(TYPICAL_CYCLE[0])}px;height:${y(TYPICAL_CYCLE[1]) - y(TYPICAL_CYCLE[0])}px"></div>`
    + v.cycles.map((d, i) => `<div class="col${out(d) ? ' out' : i === n - 1 ? ' last' : ''}" role="img" aria-label="${d} days${out(d) ? ', outside the typical range' : ''}"><span>${d}</span><i style="height:${Math.max(4, y(d))}px"></i></div>`).join('');
  byId('trendKey').textContent = `Dashed band: ${TYPICAL_CYCLE[0]} to ${TYPICAL_CYCLE[1]} days, the usual range for adults.`
    + (v.cycles.some(out) ? ' Striped bars are outside it.' : '');
}
