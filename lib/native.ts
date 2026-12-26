/** Which kind of app this is running in. The web build has no Capacitor object at all. */
interface CapacitorGlobal { isNativePlatform?(): boolean; getPlatform?(): string }
const cap = () => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;

export const isNative = (): boolean => cap()?.isNativePlatform?.() === true;
export const platform = (): 'web' | 'android' | 'ios' => (cap()?.getPlatform?.() ?? 'web') as 'web' | 'android' | 'ios';
