import { useEffect } from 'react';
import { Qr } from './ui';

/** The TV's "control from your phone" card: a one-time QR link and who is connected. */
export function RemoteOverlay({
  link, justPaired, count, names, onClose, onDisconnect, onNewLink,
}: {
  link: string | null;
  justPaired: boolean;
  count: number;
  names: string[];
  onClose: () => void;
  onDisconnect: () => void;
  onNewLink: () => void;
}) {
  // Close by itself a moment after a phone connects.
  useEffect(() => {
    if (!justPaired) return;
    const t = setTimeout(onClose, 2200);
    return () => clearTimeout(t);
  }, [justPaired, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label="Phone remote"
      onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 200, display: 'grid', placeItems: 'center', background: 'rgba(4,8,12,.72)', backdropFilter: 'blur(6px)' }}
    >
      <div
        className="frost pop"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 760, borderRadius: 28, padding: 32, display: 'flex', gap: 32, alignItems: 'center', background: 'rgba(8,16,20,.92)' }}
      >
        <div style={{ width: 240, height: 240, borderRadius: 16, background: '#F4EFE4', padding: 14, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          {justPaired ? (
            <span className="display" style={{ fontSize: 30, color: '#0C1714', textAlign: 'center' }}>Connected ✓</span>
          ) : link ? (
            <Qr text={link} size={212} />
          ) : (
            <button className="btn btn-primary" onClick={onNewLink}>New code</button>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span className="display" style={{ fontSize: 34, lineHeight: 1.05 }}>Run the game from your phone</span>
          <span style={{ fontSize: 17, lineHeight: 1.45, color: 'rgba(247,243,234,.85)' }}>
            Scan this with your own phone. The code works once, so nobody else can take over after you connect.
          </span>
          <span style={{ fontSize: 15, lineHeight: 1.45, color: 'rgba(247,243,234,.65)' }}>
            Playing too? Join from the same phone; the remote sits on top of your game.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: count ? 'var(--mint)' : 'rgba(247,243,234,.6)' }}>
              {count === 0 ? 'No phone connected' : `Connected: ${names.join(', ')}`}
            </span>
            {count > 0 && (
              <button className="btn btn-ghost" style={{ minHeight: 36, height: 36, fontSize: 14, padding: '0 12px' }} onClick={onDisconnect}>
                Disconnect {count === 1 ? 'it' : 'all'}
              </button>
            )}
            <span style={{ flexGrow: 1 }} />
            <button className="btn btn-ghost" style={{ minHeight: 36, height: 36, fontSize: 14, padding: '0 14px' }} onClick={onClose}>
              Done (Esc)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
