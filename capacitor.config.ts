import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'my.camgo.trails',
  appName: 'CamGo Trails',
  webDir: 'dist',
  server: {
    url: 'https://www.camgo.my/trails',
    cleartext: false,
    allowNavigation: ['camgo.my', 'www.camgo.my', '*.camgo.my'],
  },
  android: {
    useLegacyBridge: true,
  },
};

export default config;
