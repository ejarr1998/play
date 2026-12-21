import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { MECHANIC_LABEL } from '../lib/bank';
import type { Mechanic, Team } from '../lib/types';

export { MECHANIC_COLOR, MECHANIC_RULE } from '../lib/mechanics';
import { MECHANIC_COLOR } from '../lib/mechanics';

export function MechanicTag({ mechanic, extra }: { mechanic: Mechanic; extra?: string }) {
  return (
    <span className="tag" style={{ background: MECHANIC_COLOR[mechanic] }}>
      {MECHANIC_LABEL[mechanic]}
      {extra ? ` · ${extra}` : ''}
    </span>
  );
}

export function TvHeader({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: 56, right: 56, top: 40, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>{left}</div>
      <div style={{ color: 'var(--muted)', fontSize: 15 }}>{right}</div>
    </div>
  );
}

export function Qr({ text, size }: { text: string; size: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0C1714', light: '#F4EFE4' } })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, [text]);
  return (
    <div
      role="img"
      aria-label={`QR code for ${text}`}
      style={{ width: size, height: size, lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: svg.replace('<svg', `<svg width="${size}" height="${size}"`) }}
    />
  );
}

export function Dot({ color, size = 12, style }: { color: string; size?: number; style?: CSSProperties }) {
  return <span style={{ width: size, height: size, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0, ...style }} />;
}

export function TeamName({ team, size = 18 }: { team: Team | undefined; size?: number }) {
  return <span style={{ fontWeight: 700, fontSize: size, color: team?.color }}>Team {team?.name}</span>;
}

/** A circular countdown. `left` and `total` in ms. */
export function TimerRing({ left, total, size = 64, color = 'var(--gold)' }: { left: number; total: number; size?: number; color?: string }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const urgent = left < 5000;
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel-2)" strokeWidth={6} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={urgent ? 'var(--red)' : color} strokeWidth={6}
          strokeDasharray={c} strokeDashoffset={c * (1 - f)} strokeLinecap="round"
        />
      </svg>
      <span className="num" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: size * 0.34, color: urgent ? 'var(--red)' : 'var(--text)' }}>
        {Math.ceil(left / 1000)}
      </span>
    </div>
  );
}

export function LockIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function CheckIcon({ size = 18, color = 'var(--mint)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

/** Deterministic confetti burst from (x, y), `t` ms after it started. */
export function Confetti({ x, y, t, count = 36, colors }: { x: number; y: number; t: number; count?: number; colors: string[] }) {
  if (t <= 0 || t > 2800) return null;
  const st = t / 1000;
  return (
    <>
      {Array.from({ length: count }, (_, k) => {
        const a = (k / count) * Math.PI * 2 + k;
        const sp = 180 + ((k * 37) % 240);
        return (
          <span
            key={k}
            aria-hidden="true"
            style={{
              position: 'absolute', left: x + Math.cos(a) * sp * st, top: y + Math.sin(a) * sp * st + 280 * st * st,
              width: 6 + (k % 3) * 3, height: 10 + (k % 4) * 3, background: colors[k % colors.length],
              opacity: Math.max(0, 1 - st / 2.6), transform: `rotate(${k * 40 + t * 0.4}deg)`, borderRadius: 2, pointerEvents: 'none',
            }}
          />
        );
      })}
    </>
  );
}

export function Flash({ t, at, color = '#FFF6DD', strength = 0.35, dur = 400 }: { t: number; at: number; color?: string; strength?: number; dur?: number }) {
  if (t < at || t > at + dur) return null;
  return <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: color, opacity: strength * (1 - (t - at) / dur), pointerEvents: 'none', zIndex: 80 }} />;
}

/** Shrinks long questions so they stay at most about three lines on the TV. */
export function promptSize(prompt: string, base: number) {
  const n = prompt.length;
  return n > 140 ? Math.round(base * 0.72) : n > 100 ? Math.round(base * 0.82) : n > 70 ? Math.round(base * 0.9) : base;
}

/**
 * Font size that keeps `text` within `lines` lines at `width` px (bold display face averages about
 * 0.55em per character), between `min` and `max`. Pair with `clampLines` as a hard stop.
 */
export function fitSize(text: string, width: number, lines: number, max: number, min = 22) {
  return Math.max(min, Math.min(max, Math.floor((width * lines) / (0.55 * Math.max(1, text.length)))));
}

export function clampLines(lines: number) {
  return { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden' } as const;
}
