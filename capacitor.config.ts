import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Any reverse-DNS id works for free signing; Sideloadly/AltStore/Xcode will rewrite it to something unique to your Apple ID.
  appId: 'app.ridelink.rider',
  appName: 'RideLink',
  webDir: 'dist',
  server: {
    // Serve the bundled app from https://localhost so Google's HTTP-referrer key restriction (https://localhost/*) works.
    iosScheme: 'https',
    androidScheme: 'https',
  },
  ios: { contentInset: 'never' },
};

export default config;
