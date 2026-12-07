import { Capacitor, registerPlugin } from '@capacitor/core';
import { create } from 'zustand';

/** Mobile data generation from iOS (5G / 4G / 3G / 2G), read by our tiny native plugin. Empty on web or no SIM. */
const RadioInfo = registerPlugin<{ get(): Promise<{ tech: string; gen: string }> }>('RadioInfo');
export const useRadio = create<{ gen: string }>(() => ({ gen: '' }));

let timer: ReturnType<typeof setInterval> | undefined;
export function startRadio() {
  if (timer || !Capacitor.isNativePlatform()) return;
  const read = () => RadioInfo.get().then((r) => useRadio.setState({ gen: r.gen ?? '' })).catch(() => {});
  read();
  timer = setInterval(read, 10000);
}
