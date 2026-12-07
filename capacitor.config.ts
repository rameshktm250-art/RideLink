import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Any reverse-DNS id works for free signing; Sideloadly/AltStore/Xcode will rewrite it to something unique to your Apple ID.
  appId: 'app.ridelink.rider',
  appName: 'Gen3 Connect',
  webDir: 'dist',
  server: {
    // Serve the bundled app from https://localhost so Google's HTTP-referrer key restriction (https://localhost/*) works.
    iosScheme: 'https',
    androidScheme: 'https',
  },
  ios: { contentInset: 'never' },
  plugins: {
    // In-app updates from our own GitHub releases only: no Capgo cloud, no stats sent anywhere.
    CapacitorUpdater: { autoUpdate: false, statsUrl: '', channelUrl: '', updateUrl: '', appReadyTimeout: 15000, resetWhenUpdate: true },
  },
};

export default config;
