import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.azizulhakim.busbd',
  appName: 'BusBD Intelligence',
  webDir: 'dist',
  backgroundColor: '#f7f8f5',
  appendUserAgent: ' BusBDIntelligence/2.3.0',
  loggingBehavior: 'none',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false, minWebViewVersion: 109 },
  ios: { contentInset: 'never', preferredContentMode: 'mobile' },
  plugins: {
    CapacitorHttp: { enabled: true },
    SplashScreen: { launchAutoHide: false, backgroundColor: '#087f5b', showSpinner: false },
    StatusBar: { style: 'DARK', backgroundColor: '#f7f8f5' },
    Keyboard: { resize: 'body', resizeOnFullScreen: true },
  },
};
export default config;
