import { useEffect, useState } from 'react';
import { serverNow } from './firebase';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Progress 0..1 of `t` through the window [a, b]. */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const backOut = (x: number) => {
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
export const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

export function prefersReducedMotion() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Re-renders every animation frame while `active`, returning server time. Every screen that
 * animates reads time from here, so the TV and phones stay in step and a reloaded TV
 * picks the animation up where it should be.
 */
export function useServerNow(active = true) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      setNow(serverNow());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return now;
}

/**
 * Milliseconds since `start` (server time), ticking each frame until `duration` has passed.
 * With reduced motion it jumps straight to the end.
 */
export function useTimeline(start: number | null | undefined, duration: number) {
  const now = useServerNow(start != null && serverNow() - start < duration + 100);
  if (start == null) return 0;
  if (prefersReducedMotion()) return duration;
  return clamp(now - start, 0, duration);
}

/** Calls `fn` once when the timeline passes `at` (ms). Used for sounds and haptics. */
export function useCue(t: number, at: number, fn: () => void, key: unknown) {
  const [fired, setFired] = useState<unknown>(null);
  useEffect(() => {
    if (t >= at && fired !== key) {
      setFired(key);
      // Cues for moments long past (a reloaded screen) stay silent.
      if (t - at < 1500) fn();
    }
  }, [t, at, fn, key, fired]);
}
