/**
 * What the Android and iPhone apps need that a browser tab does not. Loaded only
 * there (see app.ts), so the website never carries it.
 *
 *  - Storage: a second copy of the records in the app's own preferences, because a
 *    web view can write late or clear its storage (see mirror.ts). Both stay on
 *    the device, and deleting reaches both.
 *  - Back: closes an open sheet, then goes to the previous screen, then leaves.
 *  - Status bar: dark or light text to match the theme.
 */
import { App } from '@capacitor/app';
import { SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { copyIn, copyOut, markChange, type Durable } from './mirror';
import { platform } from './native';
import { atRoot } from './router';
import { onSaved } from './saved';
import { closeSheet } from './sheet';

const durable: Durable = {
  get: async (key) => (await Preferences.get({ key })).value,
  set: (key, value) => Preferences.set({ key, value }),
  remove: (key) => Preferences.remove({ key }),
};

/** Run before the first screen, so what it shows is the latest saved. */
export const restore = (): Promise<void> => copyIn(localStorage, durable);

/** Android only: see ScreenColorPlugin.java */
const ScreenColor = registerPlugin<{ set(options: { color: string }): Promise<void> }>('ScreenColor');

async function matchBars(): Promise<void> {
  const dark = document.documentElement.dataset.theme === 'dark';
  await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
  if (platform() !== 'android') return;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  await ScreenColor.set({ color }).catch(() => undefined);
}

export function start(): void {
  // One at a time and always from the latest state, so quick saves cannot land out of order
  let last: Promise<void> = Promise.resolve();
  const copy = () => { last = last.then(() => copyOut(localStorage, durable)).catch(() => undefined); };
  onSaved(() => {
    try { markChange(localStorage); } catch { /* storage full or blocked: the screen already says so */ }
    copy();
  });
  copy();

  void matchBars();
  new MutationObserver(() => void matchBars()).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  void App.addListener('backButton', () => {
    if (closeSheet()) return;
    if (atRoot()) void App.minimizeApp();
    else history.back();
  });
}
