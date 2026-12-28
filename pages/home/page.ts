// Today: cycle ring, key dates, confidence, daily log, period start and end, phase + confirm ovulation, health flags.
// Cycle trends live on Insights.
import { recordedPeriodDays, estimatedDays } from '@lib/calendar';
import { addDays, diffDays, parseDate, startsNeeded, toISO } from '@lib/cycle';
import { buildCycleView, dateOfDay, ringFor, type CycleView, type Phase } from '@lib/cycleView';
import { byId, esc, todayIso } from '@lib/dom';
import { estimateUnsuitable } from '@lib/context';
import { greetingForThisVisit, withName } from '@lib/greeting';
import { openLogSheet } from '@lib/logSheet';
import { endPeriod, openPeriod, startPeriod, startProblem, todayAction } from '@lib/periodActions';
import { addSheet, closeSheet as closeAnySheet, openSheet as showSheet } from '@lib/sheet';
import { needsUpdate, openPerson } from '@lib/shareSheets';
import { people, received } from '@lib/shareStore';
import { statusOn } from '@lib/shareWords';
import { load, savedName, savePeriods } from '@lib/store';
import { isNative } from '@lib/native';
import { mountTabbar } from '@lib/tabbar';
import { toast } from '@lib/toast';
import { describeEntry, LOG_KINDS, loadTracking, loggedKinds, saveTracking, type LogKind, type OvulationSign } from '@lib/tracking';
import type { Period } from '@lib/types';
import { navigate, redirect } from '@lib/router';

/** Called by the router each time this screen is shown. */
export default function mount(signal: AbortSignal): void {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const today = todayIso();

  // ---------- Formatting ----------
  const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const fmtRange = (a: string, b: string) => {
    if (a === b) return fmt(a);
    return a.slice(0, 7) === b.slice(0, 7) ? `${fmt(a)}–${Number(b.slice(8))}` : `${fmt(a)} – ${fmt(b)}`;
  };
  const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} days ago` : `in ${n} days`);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ---------- Static content ----------
  const LOG_ITEMS: Record<LogKind, { label: string; icon: string }> = {
    flow: { label: 'Flow', icon: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>' },
    mood: { label: 'Mood', icon: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.6"/>' },
    symptoms: { label: 'Symptoms', icon: '<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/>' },
    temp: { label: 'Temp', icon: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>' },
  };

  const SIGNS: { key: OvulationSign; title: string; detail: string }[] = [
    { key: 'lh', title: 'Positive ovulation test', detail: 'LH strip turned positive' },
    { key: 'bbt', title: 'Temperature rise', detail: 'Morning temp up ~0.2–0.5°C for 3 days' },
    { key: 'cm', title: 'Egg-white mucus', detail: 'Clear, stretchy discharge' },
    { key: 'pain', title: 'Ovulation pain', detail: 'One-sided pelvic twinge' },
  ];

  const PHASE_LABEL: Record<Phase, string> = {
    Period: 'Period phase',
    Follicular: 'Follicular phase',
    'Fertile window': 'Fertile window',
    Luteal: 'Luteal phase',
    Late: 'Period expected',
    Tracking: 'Keep logging',
  };

  function phaseCopy(v: CycleView): { title: string; text: string } {
    const [f0, f1] = v.fertile ?? [0, 0];
    switch (v.phase) {
      case 'Period':
        return { title: `Period · days 1–${v.periodDays}`,
          text: 'Hormones are at their lowest. Rest, iron-rich food and gentle movement can help with fatigue and cramps.' };
      case 'Follicular':
        return { title: `Follicular · days ${v.periodDays + 1}–${f0 - 1}`,
          text: 'Estrogen is rising, so energy and focus often pick up. Logging your morning temperature now helps confirm when ovulation happens.' };
      case 'Fertile window':
        return { title: `Fertile window · days ${f0}–${f1}`,
          text: 'Pregnancy is most likely now. Watch for egg-white mucus or a positive ovulation test, then confirm below.' };
      case 'Luteal':
        if (today >= v.next!.from) {
          return { title: `Luteal · day ${v.cycleDay}`,
            text: 'Your period could start any day now. It helps to keep a pad or whatever you use close by.' };
        }
        return { title: `Luteal · days ${v.ovulationDay! + 1}–${v.length}`,
          text: 'Progesterone rises after ovulation. Bloating, breast tenderness or mood dips before your period are common.' };
      case 'Late':
        return { title: `Period expected · day ${v.cycleDay}`,
          text: `Your period was estimated for ${fmtRange(v.next!.from, v.next!.to)}. Cycles shift for many reasons, like stress, travel or illness, and one later cycle is common. If it has started, add the date. If it hasn't and you could be pregnant, a test can tell you.` };
      case 'Tracking':
        if (v.estimateOff) {
          return { title: `Day ${v.cycleDay}`,
            text: 'Date-based estimates are off for your current life stage. You can still log bleeding and symptoms, and change this in your setup answers anytime.' };
        }
        return { title: `Day ${v.cycleDay}`,
          text: 'SikLo shows phases once it can estimate your next period, after 3 complete cycles. Until then, keep adding period start dates. If you notice ovulation signs, you can confirm them below.' };
    }
  }

  // ---------- Rendering ----------
  function renderHeader(): void {
    const name = savedName();
    byId('greeting').textContent = withName(greetingForThisVisit(), name);
    if (name) {
      const avatar = byId('avatar');
      avatar.textContent = [...name][0].toUpperCase(); // first character, emoji-safe
      avatar.setAttribute('aria-label', `Your profile (${name})`);
    }
    byId('todayLabel').textContent = parseDate(today).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
  }

  const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let firstDraw = true;

  /** Counts the big cycle-day number up from 1. */
  function countUp(el: HTMLElement, to: number): void {
    if (!motion() || to <= 1) { el.textContent = String(to); return; }
    const start = performance.now(), ms = Math.min(700, 250 + to * 20);
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      el.textContent = String(Math.max(1, Math.round(1 + (to - 1) * (1 - (1 - k) ** 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function drawRing(v: CycleView): void {
    const svg = byId('ring') as unknown as SVGSVGElement;
    svg.innerHTML = '';
    const animate = firstDraw && motion();
    firstDraw = false;
    let order = 0; // arcs draw one after another
    const ring = ringFor(v);
    const C = 125, R = 108, W = 18, L = ring.days;
    const set = (el: Element, attrs: Record<string, string | number>) => Object.entries(attrs).forEach(([k, val]) => el.setAttribute(k, String(val)));

    const arc = (from: number, to: number, color: string) => {
      const c = document.createElementNS(SVG_NS, 'circle');
      const gap = 0.18;
      set(c, { cx: C, cy: C, r: R, fill: 'none', stroke: color, 'stroke-width': W, pathLength: L,
        'stroke-dasharray': `${to - from + 1 - gap} ${L}`, 'stroke-dashoffset': -(from - 1) - gap / 2,
        transform: `rotate(-90 ${C} ${C})` });
      svg.appendChild(c);
      if (animate) {
        // Grow each arc from its start around the ring
        c.animate([{ strokeDasharray: `0 ${L}` }, { strokeDasharray: `${to - from + 1 - gap} ${L}` }],
          { duration: 700, delay: order++ * 140, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'backwards' });
      }
    };
    const point = (day: number) => {
      const a = ((day - 0.5) / L) * 2 * Math.PI - Math.PI / 2;
      return [C + R * Math.cos(a), C + R * Math.sin(a)];
    };
    const dot = (day: number, r: number, fill: string, stroke = 'none', sw = 0) => {
      const [x, y] = point(day);
      const c = document.createElementNS(SVG_NS, 'circle');
      set(c, { cx: x, cy: y, r, fill, stroke, 'stroke-width': sw });
      c.style.transformBox = 'fill-box';
      c.style.transformOrigin = 'center';
      svg.appendChild(c);
      if (animate) {
        c.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }],
          { duration: 420, delay: 520 + order * 60, easing: 'ease-out', fill: 'backwards' });
      }
    };

    arc(1, L, cssVar('--purple-100'));
    arc(1, ring.periodDays, cssVar('--period'));
    if (ring.fertile) arc(ring.fertile[0], ring.fertile[1], cssVar('--fertile'));
    if (ring.ovulationDay) dot(ring.ovulationDay, 3, cssVar('--white'));
    dot(ring.todayDay, 11, cssVar('--white'), cssVar('--ink'), 4);

    // Before an estimate exists the ring is only a guide; say so
    const note = byId('ringNote');
    note.hidden = ring.scale === 'estimate';
    note.textContent = v.estimateOff
      ? 'Estimates are off for your current life stage, so the ring is only a guide.'
      : ring.scale === 'average'
      ? `The ring shows your average ${ring.days}-day cycle until SikLo can estimate your next period.`
      : `The ring shows a typical ${ring.days}-day cycle until SikLo learns yours.`;

    if (animate) countUp(byId('dayNum'), v.cycleDay);
    else byId('dayNum').textContent = String(v.cycleDay);
    byId('phaseName').textContent = PHASE_LABEL[v.phase];
    byId('phaseName').dataset.p = v.phase;
    byId('ring').setAttribute('aria-label', `Cycle day ${v.cycleDay}, ${PHASE_LABEL[v.phase]}`);
    byId('legendFertile').hidden = !v.fertile;
  }

  /** The one thing most people open the app to find out, in words. */
  function renderHeadline(v: CycleView, periods: readonly Period[]): void {
    const say = (big: string, small: string) => { byId('headline').textContent = big; byId('headlineSub').textContent = small; };
    const going = openPeriod(periods, today);
    if (going || v.phase === 'Period') {
      say(`Day ${v.cycleDay} of your period`, going ? 'Tell SikLo when it ends so your estimates stay right.' : 'Go gently today.');
    } else if (v.next) {
      const n = diffDays(parseDate(today), parseDate(v.next.likely));
      const range = `Estimate: ${fmtRange(v.next.from, v.next.to)}`;
      if (today > v.next.to) say('Later than estimated', `${range}. One later cycle is common.`);
      else if (today >= v.next.from) say('Period may start any day', range);
      else say(`Period in about ${n} days`, range);
    } else if (v.estimateOff) say(`Day ${v.cycleDay}`, 'Estimates are off for your current life stage.');
    else say('Getting to know your cycle', `${plural(startsNeeded(periods, v.prediction), 'more period date')} until SikLo can estimate the next one.`);
  }

  /** Sunday to Saturday of this week, coloured like the Calendar. */
  function renderWeek(v: CycleView | null, periods: readonly Period[]): void {
    const recorded = recordedPeriodDays(periods);
    const est = estimatedDays(v);
    const entries = loadTracking().entries;
    const now = parseDate(today);
    byId('week').innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(now, i - now.getUTCDay());
      const iso = toISO(d);
      const rec = recorded.get(iso);
      const [cls, what] = rec && !rec.spotting ? ['p', 'period day'] : est.predicted.has(iso) ? ['e', 'period expected']
        : est.fertile.has(iso) || est.ovulation === iso ? ['f', 'estimated fertile day'] : ['', ''];
      const logged = !!entries[iso];
      const name = d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
      return `<button class="day ${cls}${iso === today ? ' now' : ''}" type="button" data-date="${iso}"${iso > today ? ' disabled' : ''}
        aria-label="${[name, iso === today ? 'today' : '', what, logged ? 'logged' : '', iso > today ? '' : 'tap to log'].filter(Boolean).join(', ')}">
        ${name[0]}<b>${d.getUTCDate()}</b><i${logged ? ' class="on"' : ''}></i></button>`;
    }).join('');
  }

  /** "My period started" or "ended": a day, one tap, done. */
  function pickPeriodDay(what: 'start' | 'end', periods: readonly Period[], save: (list: Period[], said: string) => void): void {
    const going = openPeriod(periods, today);
    const days = Array.from({ length: 7 }, (_, i) => toISO(addDays(parseDate(today), -i)))
      .filter((d) => (what === 'start' ? startProblem(periods, d, today) === null : !!going && d >= going.start_date));
    const el = addSheet(`<h3>${what === 'start' ? 'When did it start?' : 'When was the last day?'}</h3>
      <p class="sub">${what === 'start' ? 'The first day of bleeding, not spotting.' : 'The last day you had bleeding.'}</p>
      <div class="daystrip">${days.map((d, i) => `<button type="button" data-d="${d}">${d === today ? 'Today' : i === 1 && d === toISO(addDays(parseDate(today), -1)) ? 'Yesterday' : parseDate(d).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })}<span>${fmt(d)}</span></button>`).join('')}</div>
      <button class="textlink" type="button" data-other>A different day</button>`, what === 'start' ? 'Period start' : 'Period end');
    el.addEventListener('click', (e) => {
      const t = e.target as Element;
      const d = t.closest<HTMLElement>('[data-d]')?.dataset.d;
      if (d) {
        closeAnySheet();
        if (what === 'start') save(startPeriod(periods, d), `Period start saved for ${fmt(d)}`);
        else if (going) save(endPeriod(periods, going, d), `Period end saved for ${fmt(d)}`);
      } else if (t.closest('[data-other]')) {
        closeAnySheet();
        navigate('calendar', 'forward');
        toast('Tap the day in the Calendar', 2600);
      }
    });
    showSheet(el, () => setTimeout(() => el.remove(), 300));
  }

  function renderDates(v: CycleView, periods: Parameters<typeof startsNeeded>[0]): void {
    const set = (id: string, value: string, sub: string, na = false) => {
      const el = byId(id);
      el.textContent = value;
      el.classList.toggle('na', na);
      byId(`${id}S`).textContent = sub;
    };

    if (v.next) {
      const overdue = today > v.next.to;
      set('dPeriod', fmtRange(v.next.from, v.next.to), overdue ? 'later than estimated' : `likely ${fmt(v.next.likely)}`);
    } else if (v.estimateOff) {
      set('dPeriod', 'Off', 'for your life stage', true);
    } else {
      const need = startsNeeded(periods, v.prediction);
      set('dPeriod', 'Not enough data', `${plural(need, 'more date')}`, true);
    }

    if (v.fertile) {
      const a = dateOfDay(v.cycleStart, v.fertile[0]);
      const b = dateOfDay(v.cycleStart, v.fertile[1]);
      set('dFertile', fmtRange(a, b), today > b ? 'ended' : today >= a ? 'happening now' : inDays(diffDays(parseDate(today), parseDate(a))));
      const ov = dateOfDay(v.cycleStart, v.ovulationDay!);
      set('dOv', `${v.confirmed ? '' : '~'}${fmt(ov)}`, v.confirmed ? 'confirmed by you' : 'estimated');
    } else {
      const why = v.estimateOff ? 'off' : 'needs an estimate';
      set('dFertile', '–', why, true);
      set('dOv', '–', why, true);
    }
  }

  function renderConfidence(v: CycleView): void {
    const labels = ['', 'Low', 'Medium', 'High'];
    [...byId('meter').children].forEach((el, i) => el.classList.toggle('on', v.confidence !== null && i < v.confidence));
    const txt = byId('confTxt');
    const why = byId('why');
    const notBirthControl = '<li>Fertile window and ovulation are estimates. They are not a method of birth control.</li>';

    if (v.confirmed) {
      const n = v.confirmed.signs.length;
      txt.innerHTML = `<b>${labels[v.confidence!]} confidence</b> · updated from the signs you logged`;
      why.innerHTML = `<ul>
        <li>You confirmed ovulation on cycle day ${v.confirmed.day} (${plural(n, 'sign')}).</li>
        <li>The time from ovulation to your period is usually steady (about 14 days), so SikLo counts from there and allows ${plural(diffDays(parseDate(v.next!.likely), parseDate(v.next!.to)), 'day')} either way.</li>
        ${notBirthControl}</ul>`;
    } else if (v.next && v.prediction.cycle_range) {
      const [lo, hi] = v.prediction.cycle_range;
      const used = Math.min(v.prediction.cycles_used, 6);
      txt.innerHTML = `<b>${labels[v.confidence!]} confidence</b> · your recent cycles ${lo === hi ? `were ${lo}` : `ranged ${lo}–${hi}`} days`;
      why.innerHTML = `<ul>
        <li>Based on your last ${plural(used, 'cycle')} (typical length ${v.prediction.median_cycle_len} days).</li>
        <li>${lo === hi ? `They were all ${lo} days` : `Lengths ranged ${lo}–${hi} days`}, and most people's cycles also move by a few days, so SikLo shows a range, not one date.</li>
        ${used < 6 ? '<li>More recorded cycles make the estimate surer. Six is a good history.</li>' : ''}
        <li>Confirming ovulation this cycle can make the estimate surer.</li>
        ${notBirthControl}</ul>`;
    } else if (v.estimateOff) {
      txt.innerHTML = '<b>Estimates off</b> · for your current life stage';
      why.innerHTML = `<ul><li>${esc(estimateUnsuitable(saved?.profile.life_stage) ?? '')}</li>
        <li>You can change this anytime from Profile, under Change setup answers.</li></ul>`;
    } else {
      txt.innerHTML = '<b>No estimate yet</b> · SikLo needs 3 complete cycles';
      why.innerHTML = `<ul>
        <li>SikLo estimates your next period only after 3 complete cycles, so it never guesses.</li>
        <li>You have ${plural(v.prediction.cycles_used, 'complete cycle')} recorded. Add earlier start dates from your Profile.</li>
        <li>Confirming ovulation this cycle gives an estimate sooner.</li></ul>`;
    }
  }

  function renderLog(): void {
    const entry = loadTracking().entries[today];
    const done = new Set(loggedKinds(entry));
    byId('log').innerHTML = LOG_KINDS.map((k) => `
      <button class="chip" type="button" data-kind="${k}" aria-pressed="${done.has(k)}">
        <div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LOG_ITEMS[k].icon}</svg></div>${LOG_ITEMS[k].label}
      </button>`).join('');
    const summary = entry ? describeEntry(entry) : '';
    byId('logCount').textContent = done.size ? `${done.size} of ${LOG_KINDS.length} logged` : 'Nothing logged yet';
    byId('logSummary').textContent = summary;
    byId('logSummary').hidden = !summary;
  }

  function renderPhase(v: CycleView): void {
    const { title, text } = phaseCopy(v);
    byId('phaseTitle').textContent = title;
    byId('phaseCopy').textContent = text;

    byId('openSheet').hidden = !!v.confirmed || v.estimateOff || v.cycleDay <= v.periodDays;
    byId('confirmedNote').hidden = !v.confirmed;
    byId('confirmedTxt').textContent = v.confirmed ? `Ovulation confirmed on day ${v.confirmed.day}` : '';
  }

  const infoIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 8v5M12 16.5h.01"/><circle cx="12" cy="12" r="9"/></svg>';

  function renderFlags(v: CycleView): void {
    const t = loadTracking();
    const flags = v.flags.filter((f) => !t.dismissed.includes(f.key));
    const el = byId('flags');
    if (!flags.length) {
      el.innerHTML = v.cycles.length
        ? '<div class="card flag-ok">Nothing in your recent cycles stands out from the usual ranges.</div>'
        : '<div class="card flag-ok">SikLo looks for patterns once you have at least one complete cycle.</div>';
      return;
    }
    el.innerHTML = flags.map((f) => {
      const reported = t.reported.includes(f.key);
      return `
      <div class="card flag" data-key="${esc(f.key)}">
        <div class="row"><div class="dot">${infoIcon}</div><div><div class="t">${esc(f.title)}</div><p>${esc(f.text)}</p></div></div>
        <div class="acts">
          <button class="pill solid" type="button" data-act="report"${reported ? ' disabled' : ''}>${reported ? 'Saved to Insights' : 'Save for a check-up'}</button>
          <button class="pill" type="button" data-act="dismiss">Dismiss</button>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- Page ----------
  const saved = load();
  if (!saved) {
    redirect('index'); // nothing saved yet: start setup
  } else {
    mountTabbar(byId('tabbar'));
    renderHeader();
    let view: CycleView | null = null;

    let periods: Period[] = [...saved.periods];
    // Calendars shared with this person, and people waiting for this person's new dates
    const renderSharing = () => {
      const theirs = received()[0]?.shared, waiting = people().filter(needsUpdate);
      byId('sharedTip').hidden = !theirs;
      if (theirs) byId('sharedTip').innerHTML = `<b>${esc(theirs.from)}:</b> ${esc(statusOn(theirs, today).title)}. <u>See calendar</u>`;
      byId('updateTip').hidden = !waiting.length;
      if (waiting.length) byId('updateTip').innerHTML = `<b>Your dates changed</b> since you last shared with ${esc(waiting[0].name)}. <u>Send a new link</u>`;
    };
    byId('sharedTip').addEventListener('click', () => navigate('shared', 'forward'));
    byId('updateTip').addEventListener('click', () => {
      const p = people().find(needsUpdate);
      if (p) openPerson(p, renderSharing);
    });

    const render = () => {
      renderSharing();
      view = buildCycleView(periods, today, loadTracking().ovulation, { estimate: !estimateUnsuitable(saved.profile.life_stage) });
      byId('empty').hidden = !!view;
      byId('cycleContent').hidden = byId('moreContent').hidden = !view;
      renderWeek(view, periods);
      renderLog();
      if (!view) return;
      renderHeadline(view, periods);
      drawRing(view);
      renderDates(view, periods);
      renderConfidence(view);
      renderPhase(view);
      renderFlags(view);
      const action = todayAction(periods, today);
      const btn = byId('periodBtn');
      btn.hidden = !action;
      btn.dataset.do = action ?? '';
      // Stands out when a period is likely or its end is awaited, and stays quiet mid-cycle
      const near = !view.next || diffDays(parseDate(today), parseDate(view.next.from)) <= 3;
      btn.className = `btn ${action === 'end' || near ? 'period' : 'ghost'}`;
      btn.textContent = action === 'end' ? 'My period ended' : 'My period started';
    };
    render();

    // On an iPhone, a website's records can be deleted; the phone apps' cannot
    if (!isNative()) {
      void import('@lib/webRecords').then(async (w) => {
        if (w.seenSteps() || !await w.shouldMove() || signal.aborted) return;
        byId('keepTip').hidden = false;
        byId('keepTip').addEventListener('click', () => { byId('keepTip').hidden = true; w.showHomeScreenSteps(); });
      });
    }

    // Starting and ending a period
    const savePeriodList = (list: Period[], said: string) => {
      if (!savePeriods(list)) { toast('Saving is blocked on this device'); return; }
      periods = [...load()!.periods];
      render();
      toast(said);
    };
    byId('periodBtn').addEventListener('click', () => pickPeriodDay(byId('periodBtn').dataset.do as 'start' | 'end', periods, savePeriodList));
    byId('emptyStart').addEventListener('click', () => pickPeriodDay('start', periods, savePeriodList));

    // The daily log, for today or any earlier day this week
    const logged = (kind?: LogKind) => {
      render();
      if (kind) byId('log').querySelector(`[data-kind="${kind}"]`)?.classList.add('pop');
    };
    byId('week').addEventListener('click', (e) => {
      const d = (e.target as Element).closest<HTMLElement>('[data-date]')?.dataset.date;
      if (d) openLogSheet(d, logged);
    });

    // Confidence explainer
    const confBtn = byId('confBtn');
    confBtn.addEventListener('click', () => {
      const open = confBtn.getAttribute('aria-expanded') !== 'true';
      confBtn.setAttribute('aria-expanded', String(open));
      const why = byId('why');
      why.hidden = !open;
      if (open && motion()) why.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    });

    byId('log').addEventListener('click', (e) => {
      const chip = (e.target as Element).closest<HTMLElement>('.chip');
      if (chip) openLogSheet(today, logged, chip.dataset.kind as LogKind);
    });

    // Health flags
    byId('flags').addEventListener('click', (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
      const key = btn?.closest<HTMLElement>('.flag')?.dataset.key;
      if (!btn || !key || !view) return;
      if (btn.dataset.act === 'report') {
        saveTracking((t) => { if (!t.reported.includes(key)) t.reported.push(key); });
        toast('Saved under Insights');
      } else {
        saveTracking((t) => { if (!t.dismissed.includes(key)) t.dismissed.push(key); });
      }
      renderFlags(view);
    });

    // Confirm ovulation sheet
    const sheet = byId('sheet');
    const opts = byId('opts');
    const minus = byId<HTMLButtonElement>('dMinus');
    const plus = byId<HTMLButtonElement>('dPlus');
    const saveOv = byId<HTMLButtonElement>('saveOv');
    let pickDay = 1;

    opts.innerHTML = SIGNS.map((s) => `
      <button class="opt" type="button" role="checkbox" aria-checked="false" data-k="${s.key}">
        <span class="box"></span><span><b>${s.title}</b><small>${s.detail}</small></span>
      </button>`).join('');

    const bounds = () => [view!.periodDays + 1, view!.cycleDay] as const; // after the period, never in the future
    const updatePick = () => {
      const [min, max] = bounds();
      byId('dVal').textContent = `Day ${pickDay} · ${fmt(dateOfDay(view!.cycleStart, pickDay))}`;
      minus.disabled = pickDay <= min;
      plus.disabled = pickDay >= max;
      saveOv.disabled = !opts.querySelector('[aria-checked="true"]');
    };
    const openSheet = () => {
      if (!view) return;
      const [min, max] = bounds();
      const estimate = view.ovulationDay ?? max;
      pickDay = Math.min(max, Math.max(min, estimate));
      opts.querySelectorAll('.opt').forEach((o) => o.setAttribute('aria-checked', 'false'));
      updatePick();
      showSheet(sheet);
    };
    const closeSheet = closeAnySheet;

    byId('openSheet').addEventListener('click', openSheet);
    byId('cancelOv').addEventListener('click', closeSheet);
    opts.addEventListener('click', (e) => {
      const o = (e.target as Element).closest<HTMLElement>('.opt');
      if (!o) return;
      o.setAttribute('aria-checked', String(o.getAttribute('aria-checked') !== 'true'));
      updatePick();
    });
    minus.addEventListener('click', () => { pickDay = Math.max(bounds()[0], pickDay - 1); updatePick(); });
    plus.addEventListener('click', () => { pickDay = Math.min(bounds()[1], pickDay + 1); updatePick(); });
    saveOv.addEventListener('click', () => {
      if (!view) return;
      const signs = [...opts.querySelectorAll<HTMLElement>('[aria-checked="true"]')].map((o) => o.dataset.k as OvulationSign);
      const cycleStart = view.cycleStart;
      saveTracking((t) => { t.ovulation = { cycle_start: cycleStart, day: pickDay, signs }; });
      closeSheet();
      render();
      toast('Predictions updated');
    });
    byId('undoOv').addEventListener('click', () => {
      saveTracking((t) => { t.ovulation = null; });
      render();
      toast('Back to the estimate');
    });
  }
}
