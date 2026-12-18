import { Capacitor } from '@capacitor/core';

/** True inside the sideloaded Capacitor shell (iOS/Android), false in a normal browser or installed PWA. */
export const isNative = Capacitor.isNativePlatform();
export const nativePlatform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'
export const isAndroid = nativePlatform === 'android';
/** what to call the phone in help text */
export const PHONE = isAndroid ? 'phone' : 'iPhone';
export const isIOSBrowser = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !isNative;
