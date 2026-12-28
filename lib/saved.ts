/** Tells whoever keeps a copy that something in localStorage changed. */
const listeners = new Set<() => void>();
/** Returns a way to stop listening. */
export const onSaved = (fn: () => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export const announceSave = (): void => [...listeners].forEach((fn) => fn());
