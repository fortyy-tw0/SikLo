import { byId } from '@lib/dom';
import { goTo } from '@lib/nav';
import { load } from '@lib/store';
import { mountThemeSwitch } from '@lib/theme';
import { keeper } from '@lib/keeper';

/** Called by the router each time this screen is shown. */
export default function mount(signal: AbortSignal): void {
  byId('startBtn').addEventListener('click', () => goTo('name', 'forward'));

  // A profile saved earlier in this browser
  if (load()) {
    const resume = byId<HTMLButtonElement>('resumeBtn');
    resume.hidden = false;
    resume.addEventListener('click', () => goTo('home', 'forward'));
  }

  // Someone who only wants to see a calendar shared with them needs no setup
  byId('sharedBtn').addEventListener('click', () => goTo('shared', 'forward'));

  // On a new phone or browser, or after erasing.
  // Loaded before the button shows: iPhone only opens a file picker straight from the tap,
  // not after waiting for code to load
  void keeper().then(async (k) => {
    if (signal.aborted) return;
    byId('restoreBtn').hidden = false;
    byId('restoreBtn').addEventListener('click', k.restoreBackup);
    if ('shouldMove' in k && await k.shouldMove() && !signal.aborted) {
      byId('keepTip').hidden = false;
      byId('keepTip').addEventListener('click', k.showHomeScreenSteps);
    }
  });

  // Light or dark: users pick what suits them; every page follows the choice
  mountThemeSwitch(byId<HTMLButtonElement>('themeSwitch'));
}
