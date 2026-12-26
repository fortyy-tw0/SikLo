/** Tells the phone app that something in localStorage changed. The website has no listener. */
let listener: (() => void) | null = null;
export const onSaved = (fn: () => void): void => { listener = fn; };
export const announceSave = (): void => listener?.();
