/**
 * Sharing in the phone apps: the phone's own share window, and the Home Screen widget
 * that shows a calendar someone shared (SharePlugin.java and SharePlugin.swift).
 */
import { registerPlugin } from '@capacitor/core';
import { todayIso } from './dom';
import { onSaved } from './saved';
import { received } from './shareStore';
import { widgetPlan } from './shareWords';

const Phone = registerPlugin<{
  /** Rejects when the window was closed without choosing, where the phone says so. */
  send(options: { text: string }): Promise<void>;
  /** The widget's words for the days ahead, or null to empty it. */
  setWidget(options: { plan: string | null }): Promise<void>;
  /** Android can offer to place it. `asked` is false where the person has to add it by hand. */
  placeWidget(): Promise<{ asked: boolean }>;
}>('Share');

export const sendText = (text: string): Promise<void> => Phone.send({ text });
export const placeWidget = (): Promise<boolean> => Phone.placeWidget().then((r) => r.asked, () => false);

let shown: string | null | undefined;
function refresh(): void {
  const first = received()[0];
  const plan = first ? widgetPlan(first.shared, todayIso()) : null;
  const text = plan && JSON.stringify(plan);
  if (text === shown) return;
  shown = text;
  void Phone.setWidget({ plan: text }).catch(() => { shown = undefined; });
}

/** On opening the app and after each change, deleting included. */
export function keepWidget(): void {
  refresh();
  onSaved(refresh);
}
