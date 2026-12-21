import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { sfx } from '../lib/sfx';
import { TEAM_IDS } from '../lib/types';
import type { HostEngine } from './engine';

/** What Space / → does right now, in words for the control bar. */
function nextLabel(e: HostEngine) {
  const s = e.state;
  switch (s.phase) {
    case 'lobby':
      return e.canStart() ? 'Start game' : null;
    case 'intro':
      return 'First question';
    case 'question':
      return s.judging ? null : s.question?.mechanic === 'speed' ? 'Skip question' : 'Close answers';
    case 'reveal':
      return s.reveal?.board?.some((b) => !b.shown) ? 'Flip next answer' : 'Next';
    case 'standings':
      return s.round >= s.plan.length ? 'Final Wager' : 'Next round';
    case 'wager':
      return 'Show the final question';
    case 'final':
      return 'Close answers';
    case 'finalReveal':
      return 'Confirm scores';
    default:
      return null;
  }
}

export function HostControls({ engine, onUnlock }: { engine: HostEngine; onUnlock: () => void }) {
  const [visible, setVisible] = useState(true);
  // Live audio state: whether the browser is actually playing, and whether the host muted it.
  const audioOn = useSyncExternalStore(sfx.subscribe, () => sfx.ready);
  const muted = useSyncExternalStore(sfx.subscribe, () => sfx.muted);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poke = useCallback(() => {
    setVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), 3500);
  }, []);

  const next = useCallback(() => {
    const s = engine.state;
    if (s.phase === 'lobby') void engine.start();
    else if (s.phase === 'finalReveal') void engine.confirmFinal();
    else void engine.next();
  }, [engine]);

  const toggleMute = useCallback(() => {
    sfx.unlock();
    sfx.setMuted(!sfx.muted);
  }, []);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const s = engine.state;
      const k = ev.key.toLowerCase();
      if (k === ' ' || k === 'enter' || k === 'arrowright') {
        // Let focused buttons handle their own Enter/Space.
        if (el?.tagName === 'BUTTON' && (k === ' ' || k === 'enter')) return;
        ev.preventDefault();
        next();
      } else if (k === 'm') toggleMute();
      else if (k === 'f') fullscreen();
      else if (s.phase === 'question' && s.judging && (k === 'c' || k === 'w')) void engine.judge(k === 'c');
      else if (s.phase === 'finalReveal' && /^[1-4]$/.test(k)) {
        const t = TEAM_IDS[Number(k) - 1];
        if (engine.teams[t]) void engine.toggleFinalMark(t);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, next, toggleMute, fullscreen, audioOn, onUnlock]);

  useEffect(() => {
    poke();
    const onMove = () => poke();
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [poke]);

  const label = nextLabel(engine);
  const show = visible || !audioOn || confirmEnd;

  return (
    <>
      {audioOn && muted && (
        <span style={{ position: 'absolute', top: 16, right: 16, zIndex: 100, fontSize: 13, fontWeight: 700, color: 'var(--bg)', background: 'var(--gold)', borderRadius: 8, padding: '6px 10px' }}>
          Muted · press M
        </span>
      )}
      {!audioOn && (
        <button
          onClick={onUnlock}
          className="btn btn-primary pop"
          style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 100, height: 52, fontSize: 17, boxShadow: '0 10px 30px rgba(0,0,0,.5)' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /></svg>
          Sound is off · click anywhere to turn it on
        </button>
      )}
      <div
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, height: 72, zIndex: 90,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px',
          background: 'linear-gradient(transparent, rgba(7,14,12,0.92) 45%)',
          opacity: show ? 1 : 0, transition: 'opacity 300ms', pointerEvents: show ? 'auto' : 'none',
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--faint)', fontSize: 13 }}>
          <span className="num" style={{ color: 'var(--muted)', fontWeight: 700, letterSpacing: 2 }}>{engine.code}</span>
          <span>· Space next · M mute · F full screen{engine.state.judging ? ' · C/W override' : ''}</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={toggleMute} aria-pressed={muted}>
            {muted ? 'Unmute (M)' : 'Mute (M)'}
          </button>
          <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={fullscreen}>
            Full screen
          </button>
          {engine.state.phase !== 'lobby' &&
            (confirmEnd ? (
              <>
                <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={() => setConfirmEnd(false)}>
                  Keep playing
                </button>
                <button
                  className="btn"
                  style={{ minHeight: 40, height: 40, fontSize: 14, background: 'var(--red)', borderColor: 'var(--red)', color: 'var(--bg)' }}
                  onClick={() => {
                    setConfirmEnd(false);
                    void engine.playAgain();
                  }}
                >
                  End and return to lobby
                </button>
              </>
            ) : (
              <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={() => setConfirmEnd(true)}>
                End game
              </button>
            ))}
          {label && (
            <button className="btn btn-primary" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={next}>
              {label} →
            </button>
          )}
        </div>
      </div>
    </>
  );
}
