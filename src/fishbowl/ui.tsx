import { memo, useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { rnd } from '../lib/scenery';
import { serverNow } from '../lib/firebase';
import { drifter, INK, koiRing, PAPER, pond, SEASONS, type KoiKind } from './art';
import { KOI, koiSvg } from './characters';
import { act } from './net';
import { endTurn, TEAMS, VERDICT_MS, type Player, type Players, type State, type TeamIdx } from './game';
import './fishbowl.css';

const FONTS = 'https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Kaku+Gothic+New:wght@700;900&display=swap';

/** Fonts, title and browser bar color, only while a Fish Bowl page is open. */
export function useFishBowlPage(title: string, round: number) {
  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = FONTS;
    document.head.append(l);
  }, []);
  useEffect(() => {
    document.title = title;
  }, [title]);
  const water = (SEASONS[round - 1] ?? SEASONS[0]).water;
  useEffect(() => {
    document.body.style.background = water;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', water);
  }, [water]);
}

const Art = memo(function Art({ html, box, style, className, fill }: { html: string; box: string; style?: CSSProperties; className?: string; fill?: boolean }) {
  return <svg aria-hidden="true" viewBox={box} preserveAspectRatio={fill ? 'xMidYMid slice' : undefined} className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
});

/** The pond behind a phone screen, in the round's season. */
export function PhonePond({ round, still }: { round: number; still?: boolean }) {
  const html = useMemo(() => pond(390, 844, 195, 360, round), [round]);
  return (
    <>
      <Art html={html} box="0 0 390 844" className="fb-water" fill />
      {!still && <Drift round={round} n={7} w={100} unit="vw" h="110vh" />}
    </>
  );
}

export function TvPond({ round, cx = 640 }: { round: number; cx?: number }) {
  const html = useMemo(() => pond(1280, 720, cx, 352, round), [round, cx]);
  return (
    <>
      <Art html={html} box="0 0 1280 720" style={{ position: 'absolute', inset: 0 }} />
      <Drift round={round} n={14} w={1280} unit="px" h="780px" />
    </>
  );
}

function Drift({ round, n, w, unit, h }: { round: number; n: number; w: number; unit: string; h: string }) {
  return (
    <div aria-hidden="true" style={{ position: unit === 'vw' ? 'fixed' : 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="fb-drift" style={{ '--x': `${rnd(i, 1) * w * 0.9}${unit}`, '--h': h, animationDuration: `${18 + rnd(i, 2) * 16}s`, animationDelay: `${-rnd(i, 3) * 34}s` } as CSSProperties}>
          <Art html={drifter(round, i)} box="-24 -24 48 48" style={{ width: 26 + rnd(i, 4) * 16, display: 'block' }} />
        </div>
      ))}
    </div>
  );
}

/** Koi circling whatever is in the middle. */
export function Ring({ size, kinds = ['red', 'black'], round = 1, disc = true, children, seconds = 40 }: { size: number; kinds?: KoiKind[]; round?: number; disc?: boolean; children?: ReactNode; seconds?: number }) {
  const id = useId();
  const key = kinds.join();
  const html = useMemo(() => koiRing(`k${id}`, 720, key.split(',') as KoiKind[]), [id, key]);
  const season = SEASONS[round - 1] ?? SEASONS[0];
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none', display: 'grid', placeItems: 'center' }}>
      {disc && <div style={{ position: 'absolute', inset: '4%', borderRadius: '50%', background: season.deep }} />}
      <div className="fb-spin" style={{ position: 'absolute', inset: 0, animationDuration: `${seconds}s` }}>
        <Art html={html} box="0 0 720 720" style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible' }} />
      </div>
      <div style={{ position: 'relative' }}>{children}</div>
    </div>
  );
}

/** A player's koi. */
export const Face = memo(function Face({ koi, size, flip, className }: { koi?: number; size: number; flip?: boolean; className?: string }) {
  const id = useId();
  const html = useMemo(() => koiSvg(koi ?? 0, `f${id}`), [koi, id]);
  return (
    <span className={`fb-face ${className ?? ''}`} style={{ width: size }}>
      <Art html={html} box="-14 -4 258 196" style={{ width: size, transform: flip ? 'scaleX(-1)' : undefined }} />
    </span>
  );
});

/** The paper clock with a red ring that runs down. */
export function Clock({ ms, total, size }: { ms: number; total: number; size: number }) {
  const left = Math.max(0, Math.min(1, ms / total));
  const secs = Math.ceil(ms / 1000);
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div role="timer" className={ms > 0 && secs <= 10 ? 'fb-hurry' : undefined} style={{ position: 'relative', width: size, height: size }}>
      <svg viewBox="0 0 108 108" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
        <circle cx="54" cy="54" r="52" fill={PAPER} stroke={INK} strokeWidth="3" />
        <circle cx="54" cy="54" r={r} fill="none" stroke="#e9d9b4" strokeWidth="7" />
        <circle cx="54" cy="54" r={r} fill="none" stroke="#e63a24" strokeWidth="7" strokeDasharray={`${c * left} ${c}`} transform="rotate(-90 54 54)" />
      </svg>
      <span className="t" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: size * (secs > 99 ? 0.28 : 0.36), color: INK, letterSpacing: '-.03em' }}>{Math.max(0, secs)}</span>
    </div>
  );
}

export function Qr({ text, size }: { text: string; size: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: INK, light: PAPER } }).then(setSrc, () => setSrc(''));
  }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt={`QR code to join: ${text}`} style={{ display: 'block' }} /> : <div style={{ width: size, height: size }} />;
}

/** Server time, ticking ten times a second while `on`. */
export function useNow(on: boolean) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(serverNow());
    if (!on) return;
    const h = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(h);
  }, [on]);
  return now;
}

/** Fires once when `n` changes to something bigger than it was. */
export function useRise(n: number, fn: () => void) {
  const [seen, setSeen] = useState(n);
  useEffect(() => {
    if (n === seen) return;
    setSeen(n);
    if (n > seen) fn();
  }, [n, seen, fn]);
}

/** If the clue giver's phone died, any other phone closes the turn a little after time runs out. */
export function useTurnGuard(code: string, s: State | null, players: Players) {
  const deadline = s?.phase === 'turn' ? s.turn?.deadline : null;
  const no = s?.turn?.no;
  useEffect(() => {
    if (!deadline) return;
    const wait = deadline + VERDICT_MS + 500 + Math.random() * 1500 - serverNow();
    const h = setTimeout(() => void act(code, (v) => (v.turn?.no === no ? endTurn(v, players, null, serverNow()) : v)).catch(() => {}), Math.max(0, wait));
    return () => clearTimeout(h);
  }, [code, deadline, no, players]);
}

export function Person({ p, size = 46, note }: { p: Player; size?: number; note?: string }) {
  return (
    <>
      <Face koi={p.koi} size={size} />
      <span style={{ opacity: p.online === false ? 0.6 : 1 }}>
        {p.name}
        {(note || p.online === false) && <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{p.online === false ? 'Phone asleep' : note}</span>}
      </span>
    </>
  );
}

export const teamName = (t: TeamIdx) => TEAMS[t];
export const koiName = (i?: number) => KOI[i ?? 0]?.name ?? '';
