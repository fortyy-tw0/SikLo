/**
 * What the Android and iPhone apps need that a browser tab does not. Loaded only
 * there (see app.ts), so the website never carries it.
 *
 *  - Storage: a web view may clear a page's localStorage when a phone runs low on
 *    space. A second copy is kept in the app's own preferences and put back if the
 *    first ever goes missing. Both stay on the device.
 *  - Back: closes an open sheet, then goes to the previous screen, then leaves.
 *  - Status bar: dark or light text to match the theme.
 */
import { App } from '@capacitor/app';
import { SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { platform } from './native';
import { atRoot } from './router';
import { onSaved } from './saved';
import { closeSheet } from './sheet';

const KEYS = ['siklo-profile', 'siklo-tracking', 'siklo-theme'] as const;

/** Copies each key that is there, and drops each that is gone, so "Delete my data" reaches both. */
async function mirror(): Promise<void> {
  for (const key of KEYS) {
    const value = localStorage.getItem(key);
    if (value === null) await Preferences.remove({ key });
    else await Preferences.set({ key, value });
  }
}

/** Run before the first screen, so a restored profile opens on Today. */
export async function restore(): Promise<void> {
  for (const key of KEYS) {
    if (localStorage.getItem(key) !== null) continue;
    const { value } = await Preferences.get({ key });
    if (value !== null) localStorage.setItem(key, value);
  }
}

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
  onSaved(() => { last = last.then(mirror).catch(() => undefined); });
  void mirror().catch(() => undefined);

  void matchBars();
  new MutationObserver(() => void matchBars()).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  void App.addListener('backButton', () => {
    if (closeSheet()) return;
    if (atRoot()) void App.minimizeApp();
    else history.back();
  });
}
