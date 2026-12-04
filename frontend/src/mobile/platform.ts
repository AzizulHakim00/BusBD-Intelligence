import { Capacitor } from '@capacitor/core';
export const isNative = () => Capacitor.isNativePlatform();
export const isMobileApp = import.meta.env.MODE === 'mobile' || isNative();
export const publicBackend = 'https://busbd-intelligence.onrender.com';
const configured = String(import.meta.env.VITE_API_BASE_URL || (isMobileApp ? publicBackend : '')).replace(/\/+$/, '');
if (configured) {
  const url = new URL(configured);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && (isMobileApp || !['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('The API base must be an HTTPS origin without credentials or a path.');
  }
}
export function apiUrl(path: string) {
  if (!path.startsWith('/api/') && path !== '/actuator/health') throw new Error('Unsupported API path');
  return configured + path;
}
