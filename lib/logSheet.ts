/**
 * The daily log, for today or any past day. One sheet holds everything, so a
 * day can be filled in without opening and saving four separate forms. Nothing
 * is written until Save, and every part is optional.
 */
import { parseDate } from './cycle';
import { esc, todayIso } from './dom';
import { addSheet, closeSheet, openSheet } from './sheet';
import { toast } from './toast';
import {
  cleanSymptom, emptyEntry, entryIsEmpty, FLOW_OPTIONS, lastSaveWorked, loadTracking, MAX_SYMPTOM, MOOD_OPTIONS, ownSymptoms, PAIN_OPTIONS, saveTracking, SYMPTOM_OPTIONS,
  type DayEntry, type LogKind,
} from './tracking';

const chips = (name: string, options: readonly { value: string; label: string }[], chosen: readonly string[], many: boolean) =>
  `<div class="logopts" data-field="${name}"${many ? '' : ' data-one'} role="group" aria-label="${esc(name)}">${options.map((o) =>
    `<button class="logopt" type="button" data-v="${esc(o.value)}" aria-pressed="${chosen.includes(o.value)}">${esc(o.label)}</button>`).join('')}</div>`;
const same = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: x }));

export function openLogSheet(date: string, onSaved: (kind?: LogKind) => void, at?: LogKind): void {
  const entry: DayEntry = { ...emptyEntry(), ...loadTracking().entries[date] };
  const had = !!loadTracking().entries[date];
  const isToday = date === todayIso();
  const day = parseDate(date).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
  const title = isToday ? 'How is today?' : 'How was this day?';

  const symptoms = [...new Set([...SYMPTOM_OPTIONS, ...ownSymptoms(loadTracking().entries), ...entry.symptoms])];

  const el = addSheet(`
    <h3>${title}</h3>
    <p class="sub">${esc(day)}. Fill in only what you want to.</p>
    <section data-kind="flow"><h4>Flow</h4>${chips('flow', FLOW_OPTIONS, entry.flow ? [entry.flow] : [], false)}</section>
    <section data-kind="symptoms"><h4>Pain</h4>${chips('pain', PAIN_OPTIONS, entry.pain ? [entry.pain] : [], false)}
      <p class="thint" data-pain-hint hidden>Severe pain, fainting, or pain with fever or very heavy bleeding needs medical care today, not only a note here.</p>
      <h4>Symptoms</h4>${chips('symptoms', same(symptoms), entry.symptoms, true)}
      <div class="ownsym"><input class="tinput" id="ownSymptom" type="text" maxlength="${MAX_SYMPTOM}" autocomplete="off" placeholder="Something else" aria-label="Another symptom, in your own words"><button class="logopt" type="button" data-add>Add</button></div></section>
    <section data-kind="mood"><h4>Mood</h4>${chips('mood', same(MOOD_OPTIONS), entry.moods, true)}</section>
    <section data-kind="temp"><h4><label for="logTemp">Temperature</label></h4>
      <div class="tempbox"><input class="tinput" id="logTemp" type="number" inputmode="decimal" step="0.1" min="33" max="43" placeholder="36.6" value="${entry.tempC ?? ''}"><span>°C</span></div>
      <p class="thint" id="logTempHint">Most useful taken each morning before getting up.</p></section>
    <section><h4><label for="logNote">Note</label></h4>
      <textarea class="tnote" id="logNote" maxlength="200" placeholder="Anything you want to remember">${esc(entry.note)}</textarea></section>
    <div class="sheetfoot">
      <button class="btn" type="button" data-save>Save</button>
      <button class="btn ghost" type="button" data-cancel>Cancel</button>
    </div>
    ${had ? '<button class="textlink" type="button" data-clear>Clear everything logged this day</button>' : ''}`, title);

  const chosen = (field: string) =>
    [...el.querySelectorAll<HTMLElement>(`[data-field="${field}"] [aria-pressed="true"]`)].map((b) => b.dataset.v!);
  const painHint = () => { el.querySelector<HTMLElement>('[data-pain-hint]')!.hidden = chosen('pain')[0] !== 'severe'; };
  painHint();

  // Their own words become a chip like the others, already chosen
  const own = el.querySelector<HTMLInputElement>('#ownSymptom')!;
  const addOwn = () => {
    const group = el.querySelector<HTMLElement>('[data-field="symptoms"]')!;
    const name = cleanSymptom(own.value, [...group.querySelectorAll<HTMLElement>('[data-v]')].map((b) => b.dataset.v!));
    own.value = '';
    if (!name) return;
    let chip = [...group.querySelectorAll<HTMLElement>('[data-v]')].find((b) => b.dataset.v === name);
    if (!chip) {
      group.insertAdjacentHTML('beforeend', `<button class="logopt" type="button" data-v="${esc(name)}">${esc(name)}</button>`);
      chip = group.lastElementChild as HTMLElement;
    }
    chip.setAttribute('aria-pressed', 'true');
  };
  el.querySelector('[data-add]')!.addEventListener('click', addOwn);
  own.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });

  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.logopt[data-v]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    const group = b.closest<HTMLElement>('[data-field]')!;
    if ('one' in group.dataset) group.querySelectorAll('.logopt').forEach((o) => o.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', String(on));   // tapping the chosen one again clears it
    painHint();
  });

  el.querySelector('[data-cancel]')!.addEventListener('click', closeSheet);
  el.querySelector('[data-save]')!.addEventListener('click', () => {
    const typed = el.querySelector<HTMLInputElement>('#logTemp')!;
    const temp = typed.value.trim() === '' ? undefined : Number(typed.value);
    if (typed.validity.badInput || (temp !== undefined && !(temp >= 33 && temp <= 43))) {
      const hint = el.querySelector<HTMLElement>('#logTempHint')!;
      hint.textContent = 'That does not look like a body temperature. It should be between 33 and 43 °C.';
      hint.classList.add('bad');
      typed.focus();
      return;
    }
    addOwn();   // typed, but Add was not tapped
    const next: DayEntry = {
      moods: chosen('mood'), symptoms: chosen('symptoms'),
      note: el.querySelector<HTMLTextAreaElement>('#logNote')!.value.trim(),
    };
    const flow = FLOW_OPTIONS.find((f) => f.value === chosen('flow')[0])?.value;
    const pain = PAIN_OPTIONS.find((p) => p.value === chosen('pain')[0])?.value;
    if (flow) next.flow = flow;
    if (pain) next.pain = pain;
    if (temp !== undefined) next.tempC = temp;
    saveTracking((t) => {
      if (entryIsEmpty(next)) delete t.entries[date];
      else t.entries[date] = next;
    });
    closeSheet();
    onSaved(at);
    toast(lastSaveWorked() ? 'Saved on this device' : 'Saving is blocked on this device');
  });
  el.querySelector('[data-clear]')?.addEventListener('click', () => {
    saveTracking((t) => { delete t.entries[date]; });
    closeSheet();
    onSaved();
    toast('Cleared');
  });

  openSheet(el, () => setTimeout(() => el.remove(), 300));
  if (at && at !== 'flow') {
    const target = el.querySelector<HTMLElement>(`section[data-kind="${at}"]`);
    if (target) el.scrollTop = target.offsetTop - 12;
  }
}
