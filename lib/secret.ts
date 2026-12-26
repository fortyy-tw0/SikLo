/**
 * Turns a code or password into a key, with the encryption built into the web view.
 * Nothing here is home-made cryptography: PBKDF2 and AES come from the system.
 */
export type Bytes = Uint8Array<ArrayBuffer>;

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const toHex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Null when the text is not hex. */
export const fromHex = (s: unknown): Bytes | null =>
  typeof s === 'string' && /^([0-9a-f]{2})+$/.test(s) ? Uint8Array.from(s.match(/../g)!, (h) => parseInt(h, 16)) : null;

/** 256 bits from what the person typed. More rounds make each guess slower. */
export async function stretch(typed: string, salt: Bytes, rounds: number): Promise<Bytes> {
  // The same accented letter can be typed as one character or two; both should work
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(typed.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}
