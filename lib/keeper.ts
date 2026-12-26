/** Backup and restore for wherever SikLo is running: the phone apps, or a browser. Each loads only its own. */
import { isNative } from './native';

export const keeper = () => (isNative() ? import('./protect') : import('./webRecords'));
