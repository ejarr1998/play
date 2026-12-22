import type { ReactNode } from 'react';
import type { ClimbChoice } from '../../lib/types';

/** Width of the words on the left; the tree has the rest. */
export const COL = 640;

export function Frame({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', left: 56, top: 36, width: COL, bottom: 84, display: 'flex', flexDirection: 'column' }}>{children}</div>;
}

export const CHOICE_LOOK: Record<ClimbChoice, { label: string; bg: string }> = {
  climb: { label: 'CLIMB', bg: 'var(--red)' },
  bank: { label: 'BANK', bg: 'var(--mint)' },
};

export function ChoiceTag({ choice, size = 14 }: { choice: ClimbChoice; size?: number }) {
  return (
    <span className="display" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.35, fontSize: size, lineHeight: 1, padding: `${size * 0.35}px ${size * 0.6}px`, borderRadius: size * 0.45, background: CHOICE_LOOK[choice].bg, color: 'var(--bg)' }}>
      <ChoiceIcon choice={choice} size={size} />
      {CHOICE_LOOK[choice].label}
    </span>
  );
}

function ChoiceIcon({ choice, size }: { choice: ClimbChoice; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {choice === 'climb' ? <path d="M12 21V4M5 11l7-7 7 7" /> : <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />}
    </svg>
  );
}
