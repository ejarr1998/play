import { useEffect, useState, type ReactNode } from 'react';

export const STAGE_W = 1280;
export const STAGE_H = 720;

/**
 * The TV is designed at 1280x720 and scaled to fill any screen, letterboxed. Every TV layout
 * can use fixed pixel positions and still look identical on a 720p TV, a 4K TV or a laptop.
 * `bleed` lets artwork run past the 1280x720 box into the letterbox bars.
 */
export function Stage({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#070E0C', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      <div
        style={{
          width: STAGE_W,
          height: STAGE_H,
          position: 'relative',
          overflow: bleed ? 'visible' : 'hidden',
          background: 'var(--bg)',
          transform: `scale(${scale})`,
          flexShrink: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}
