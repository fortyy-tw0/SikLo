/** Tells whoever keeps a copy that something in localStorage changed. */
const listeners: (() => void)[] = [];
export const onSaved = (fn: () => void): void => { listeners.push(fn); };
export const announceSave = (): void => listeners.forEach((fn) => fn());
