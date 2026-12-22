import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { sfx } from '../lib/sfx';
import { TEAM_IDS } from '../lib/types';
import { advance, nextLabel } from './actions';
import { RemoteOverlay } from './RemoteOverlay';
import { useRemoteHost } from './remoteHost';
import type { HostEngine } from './engine';

export function HostControls({ engine, onUnlock }: { engine: HostEngine; onUnlock: () => void }) {
  const [visible, setVisible] = useState(true);
  // Live audio state: whether the browser is actually playing, and whether the host muted it.
  const audioOn = useSyncExternalStore(sfx.subscribe, () => sfx.ready);
  const muted = useSyncExternalStore(sfx.subscribe, () => sfx.muted);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const remote = useRemoteHost(engine);
  const [pairing, setPairing] = useState(false);
  const { openPairing, closePairing } = remote;
  // Re-render once a second while an undo is on offer, so it disappears when it expires.
  const [, setTick] = useState(0);
  const undoOpen = engine.canUndo();
  useEffect(() => {
    if (!undoOpen) return;
    const h = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, [undoOpen]);
  const openRemote = useCallback(() => {
    setPairing(true);
    void openPairing();
  }, [openPairing]);
  const closeRemote = useCallback(() => {
    setPairing(false);
    closePairing();
  }, [closePairing]);
  const remoteNames = remote.remotes.map((u) => engine.players[u]?.name ?? 'a phone');
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poke = useCallback(() => {
    setVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), 3500);
  }, []);

  const next = useCallback(() => advance(engine), [engine]);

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
      else if (k === 'r') openRemote();
      else if (k === 'h' && s.phase === 'climbReady') void engine.climb.showHow();
      else if (k === 'u') void engine.reopenQuestion();
      else if (s.phase === 'question' && s.judging && (k === 'c' || k === 'w')) void engine.judge(k === 'c');
      else if (s.phase === 'finalReveal' && /^[1-4]$/.test(k)) {
        const t = TEAM_IDS[Number(k) - 1];
        if (engine.teams[t]) void engine.toggleFinalMark(t);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, next, toggleMute, fullscreen, openRemote, audioOn, onUnlock]);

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
  const canUndo = engine.canUndo();
  const show = visible || !audioOn || confirmEnd || pairing;

  return (
    <>
      {canUndo && (
        <div className="pop" style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 95, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 8px 8px 16px', borderRadius: 14, background: 'rgba(8,16,20,.92)', border: '1px solid rgba(255,255,255,.18)', fontSize: 15 }}>
          <span>Answers closed early.</span>
          <button className="btn btn-ghost" style={{ minHeight: 36, height: 36, fontSize: 14, padding: '0 14px' }} onClick={() => void engine.reopenQuestion()}>
            Undo: reopen (U)
          </button>
        </div>
      )}
      {pairing && (
        <RemoteOverlay
          link={remote.link}
          justPaired={!!remote.justPaired}
          count={remote.remotes.length}
          names={remoteNames}
          onClose={closeRemote}
          onDisconnect={() => void remote.disconnectAll()}
          onNewLink={() => void remote.openPairing()}
        />
      )}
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
          <span>· Space next · M mute · F full screen · R phone remote{engine.state.judging ? ' · C/W override' : ''}</span>
          {remote.remotes.length > 0 && <span style={{ color: 'var(--mint)' }}>· Remote connected</span>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={toggleMute} aria-pressed={muted}>
            {muted ? 'Unmute (M)' : 'Mute (M)'}
          </button>
          <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={openRemote}>
            Phone remote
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
          {engine.state.phase === 'climbReady' && (
            <button className="btn btn-ghost" style={{ minHeight: 40, height: 40, fontSize: 14 }} onClick={() => void engine.climb.showHow()}>
              Watch again (H)
            </button>
          )}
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
