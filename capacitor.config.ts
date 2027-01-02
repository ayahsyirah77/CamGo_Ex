import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'my.camgo.trails',
  appName: 'CamGo Trails',
  webDir: 'dist',
  server: {
    url: 'https://camgo.my/trails',
    cleartext: false,
  },
  android: {
    useLegacyBridge: true,
  },
};

export default config;
