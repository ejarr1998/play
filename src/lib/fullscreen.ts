import { useEffect, useState } from 'react';

/**
 * Phone full screen. Android Chrome supports it on any page; iPhone Safari doesn't (there, "Add
 * to Home Screen" opens the game without browser bars instead, via the web manifest).
 */
export const fullscreenSupported = () => typeof document !== 'undefined' && !!document.fullscreenEnabled;

/** Must run inside a tap (browsers only allow full screen from a user gesture). */
export function enterFullscreen() {
  if (!fullscreenSupported() || document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export function exitFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

export function useFullscreen() {
  const [active, setActive] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setActive(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  return { supported: fullscreenSupported(), active, toggle: () => (active ? exitFullscreen() : enterFullscreen()) };
}
