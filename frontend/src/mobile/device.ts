import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { deviceLocation } from './location';
import { isMobileApp, isNative } from './platform';
let initialRoute: string | null = null;
export function consumeInitialRoute() { const value = initialRoute; initialRoute = null; return value; }
export function navigateMobile(path: string) { window.dispatchEvent(new CustomEvent('busbd:navigate', { detail: path })); }
export async function copyText(value: string) {
  if (isNative()) await Clipboard.write({ string: value });
  else await navigator.clipboard.writeText(value);
}
export async function shareJourney(text: string) {
  await Share.share({ title: 'BusBD journey', text, dialogTitle: 'Share your BusBD ticket' });
}
export function tapFeedback() { if (isNative()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined); }
export async function initializeDevice() {
  if (isMobileApp) document.documentElement.classList.add('mobile-app');
  if (!isNative()) return;
  document.documentElement.dataset.platform = 'native';
  void StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
  await Keyboard.addListener('keyboardWillShow', () => document.documentElement.classList.add('keyboard-open'));
  await Keyboard.addListener('keyboardWillHide', () => document.documentElement.classList.remove('keyboard-open'));
  await App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) { deviceLocation.pauseAll(); window.dispatchEvent(new Event('busbd:app-paused')); }
    else window.dispatchEvent(new Event('busbd:app-active'));
  });
  const openRoute = (value: string, launch = false) => {
    try {
      const url = new URL(value);
      if (url.protocol !== 'busbd:') return;
      const path = url.pathname && url.pathname !== '/' ? url.pathname : '/' + url.hostname;
      if (/^\/(tracking|trips|account|driver|operations|support|login|register)$/.test(path)) { if (launch) initialRoute = path; else navigateMobile(path); }
    } catch { /* Ignore unrelated links. */ }
  };
  await App.addListener('appUrlOpen', ({ url }) => openRoute(url));
  await App.addListener('backButton', ({ canGoBack }) => {
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"], .feature-hub-backdrop, .assistant-backdrop')].find(node => node.getBoundingClientRect().height > 0);
    if (dialog) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
    if (window.location.pathname !== '/' && canGoBack) window.history.back();
    else if (window.location.pathname !== '/') navigateMobile('/');
    else void App.minimizeApp();
  });
  document.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const anchor = (event.target as Element)?.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.protocol === 'https:' && url.origin !== window.location.origin) {
      event.preventDefault(); void Browser.open({ url: url.href }).catch(() => undefined);
    }
  });
  const launch = await App.getLaunchUrl();
  if (launch) openRoute(launch.url, true);
}
export function hideNativeSplash() { if (isNative()) void SplashScreen.hide().catch(() => undefined); }
