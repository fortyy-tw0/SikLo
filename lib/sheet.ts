/**
 * Bottom sheets: one way to open, close and move focus for all of them.
 * While a sheet is open the screen behind it cannot be reached by touch,
 * keyboard or screen reader. Escape and the Android back button close it.
 */
interface OpenSheet { sheet: HTMLElement; scrim: HTMLElement; before: Element | null; onClose?: () => void }
let open: OpenSheet | null = null;

const behind = () => [...document.querySelectorAll<HTMLElement>('main.screen, nav.tabbar')];

export function openSheet(sheet: HTMLElement, onClose?: () => void): void {
  closeSheet();
  let scrim = document.querySelector<HTMLElement>('#sheetScrim');
  if (!scrim) {
    scrim = document.createElement('div');
    scrim.id = 'sheetScrim';
    scrim.className = 'scrim';
    scrim.addEventListener('click', closeSheet);
  }
  sheet.before(scrim);
  open = { sheet, scrim, before: document.activeElement, onClose };
  void scrim.offsetWidth;   // so the fade runs on a scrim that was only just added
  scrim.classList.add('show');
  sheet.classList.add('show');
  sheet.scrollTop = 0;
  behind().forEach((el) => { el.inert = true; });
  sheet.tabIndex = -1;
  sheet.focus({ preventScroll: true });
}

/** Closes the open sheet. False when there was none, so Back can do its usual job. */
export function closeSheet(): boolean {
  if (!open) return false;
  const { sheet, scrim, before, onClose } = open;
  open = null;
  sheet.classList.remove('show');
  scrim.classList.remove('show');
  behind().forEach((el) => { el.inert = false; });
  if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
  onClose?.();
  return true;
}

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
}

/** Adds a sheet to the current screen; it goes when the screen does. */
export function addSheet(html: string, label: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label);
  el.innerHTML = `<div class="grab"></div>${html}`;
  document.querySelector('[data-screen]')!.append(el);
  return el;
}

/** Asks before something that cannot be undone, or with `calm`, before something that can. */
export function confirmSheet(o: { title: string; body: string; yes: string; no?: string; calm?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const el = addSheet('<h3></h3><p class="sub"></p><button class="btn danger" type="button" data-yes></button><button class="btn ghost" type="button" data-no></button>', o.title);
    el.querySelector('h3')!.textContent = o.title;
    el.querySelector('.sub')!.textContent = o.body;
    el.querySelector('[data-yes]')!.textContent = o.yes;
    el.querySelector('[data-no]')!.textContent = o.no ?? 'Cancel';
    if (o.calm) el.querySelector('[data-yes]')!.classList.remove('danger');
    let yes = false;
    el.querySelector('[data-yes]')!.addEventListener('click', () => { yes = true; closeSheet(); });
    el.querySelector('[data-no]')!.addEventListener('click', closeSheet);
    openSheet(el, () => { setTimeout(() => el.remove(), 300); resolve(yes); });
  });
}
