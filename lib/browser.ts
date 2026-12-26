/** Which browser this is, for the one thing that depends on it: whether it deletes a website's records. */
export interface Browser { ua: string; touch: number; standalone: boolean }
export const here = (): Browser => ({
  ua: navigator.userAgent, touch: navigator.maxTouchPoints,
  standalone: (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches,
});

/** Every browser on an iPhone or iPad runs on Safari's engine. An iPad says it is a Mac, but a Mac has no touch screen. */
export const isIos = (b: Browser): boolean => /iPhone|iPad|iPod/.test(b.ua) || (/Macintosh/.test(b.ua) && b.touch > 1);
const isSafari = (b: Browser) => isIos(b) || (/Safari\//.test(b.ua) && !/Chrome|Chromium|Android|Edg/.test(b.ua));
/** Whether this browser may delete the records of someone who stays away. */
export const mayExpire = (b: Browser): boolean => isSafari(b) && !b.standalone;
