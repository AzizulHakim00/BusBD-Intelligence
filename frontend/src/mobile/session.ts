import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isNative } from './platform';
const webKey = 'busbd_token';
let nativeToken: string | null = null;
let storageWarning = '';
let writes = Promise.resolve();
export const sessionWarning = () => storageWarning;
function warning() {
  storageWarning = 'Secure sign-in storage is unavailable. You can sign in, but this session may not be remembered.';
  window.dispatchEvent(new Event('busbd:storage-warning'));
}
export async function initializeSession() {
  if (!isNative()) return;
  try {
    await SecureStorage.setKeyPrefix('busbd_');
    await SecureStorage.setSynchronize(false);
    await SecureStorage.setDefaultKeychainAccess(KeychainAccess.whenUnlockedThisDeviceOnly);
    const value = await SecureStorage.get('session', false, false);
    nativeToken = typeof value === 'string' ? value : null;
    localStorage.removeItem(webKey);
  } catch { nativeToken = null; warning(); }
}
export function readSession(): string | null {
  if (isNative()) return nativeToken;
  try { return localStorage.getItem(webKey); } catch { return null; }
}
export function storeSession(value: string | null) {
  if (!isNative()) {
    value ? localStorage.setItem(webKey, value) : localStorage.removeItem(webKey);
    return;
  }
  nativeToken = value;
  writes = writes.then(async () => {
    if (value) await SecureStorage.set('session', value, false, false, KeychainAccess.whenUnlockedThisDeviceOnly);
    else await SecureStorage.remove('session', false);
  }).catch(warning);
}
