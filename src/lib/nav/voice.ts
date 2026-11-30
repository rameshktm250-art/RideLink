import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isNative } from '../native/platform';

let enabled = true;
export function setVoiceEnabled(v: boolean) {
  enabled = v;
  if (!v) {
    if (isNative) TextToSpeech.stop().catch(() => {});
    else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }
}
export function isVoiceSupported() { return isNative || (typeof window !== 'undefined' && 'speechSynthesis' in window); }

export function speak(text: string, lang = 'en-US') {
  if (!enabled) return;
  try {
    if (isNative) {
      // 'playback' keeps speaking with the screen locked (needs UIBackgroundModes=audio, set in Info.plist).
      TextToSpeech.speak({ text, lang, rate: 1.0, volume: 1.0, category: 'playback' }).catch(() => {});
      return;
    }
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang; u.rate = 1.05;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* speech is best-effort */ }
}
