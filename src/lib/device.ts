/**
 * Phone-side effects. Vibration works on Android browsers; iPhones don't expose it to web
 * pages, so there the color flood carries the moment on its own.
 */
export const haptics = {
  tap() { vibrate(12); },
  buzzIn() { vibrate([30, 30, 60]); },
  win() { vibrate([0, 220, 80, 120]); },
  lose() { vibrate([60, 60, 60]); },
  lock() { vibrate(25); },
  alert() { vibrate([100, 60, 100]); },
};

function vibrate(p: number | number[]) {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* not supported */
  }
}

/** Keeps a phone's screen awake during the game so nobody misses a question. */
export function keepAwake() {
  let lock: WakeLockSentinel | null = null;
  let stopped = false;
  const request = async () => {
    if (stopped || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      /* low battery mode or not allowed */
    }
  };
  const onVis = () => void request();
  document.addEventListener('visibilitychange', onVis);
  void request();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVis);
    void lock?.release().catch(() => {});
  };
}
