/**
 * What the Android and iPhone apps need that a browser tab does not. Loaded only
 * there (see app.ts), so the website never carries it.
 *
 *  - Storage: a second copy of the records in the app's own preferences, because a
 *    web view can write late or clear its storage (see mirror.ts). Both stay on
 *    the device, and deleting reaches both.
 *  - Lock: asks for the code before the first screen and after time away (protect.ts).
 *  - Reminders: kept in step with the records (nativeReminders.ts).
 *  - Widget: shows a calendar someone shared with this phone (nativeShare.ts).
 *  - Back: closes an open sheet, then goes to the previous screen, then leaves.
 *  - Status bar: dark or light text to match the theme.
 */
import { App } from '@capacitor/app';
import { SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { platform } from './native';
import { keepReminders } from './nativeReminders';
import { keepWidget } from './nativeShare';
import { keepCopy } from './nativeStore';
import { backOnLock, watchAway } from './protect';
import { atRoot } from './router';
import { closeSheet } from './sheet';

export { restore } from './nativeStore';
export { guard } from './protect';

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
  keepCopy();
  watchAway();
  keepReminders();
  keepWidget();

  void matchBars();
  new MutationObserver(() => void matchBars()).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  void App.addListener('backButton', () => {
    const lock = backOnLock();
    if (lock === 'closed') return;
    if (lock === 'stays') { void App.minimizeApp(); return; }
    if (closeSheet()) return;
    if (atRoot()) void App.minimizeApp();
    else history.back();
  });
}
