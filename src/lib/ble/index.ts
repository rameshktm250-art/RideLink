import { isNative } from '../native/platform';
import { nativeBackend } from './backendNative';
import { webBackend } from './backendWeb';

/** Native shell → CoreBluetooth; otherwise → Web Bluetooth. */
export const bleBackend = isNative ? nativeBackend : webBackend;
