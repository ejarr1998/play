import { enterFullscreen } from '../lib/fullscreen';
import { useState } from 'react';
import { cleanCode } from './api';

export function JoinForm({
  initialCode,
  initialName,
  error,
  onJoin,
}: {
  initialCode: string;
  initialName: string;
  error?: string;
  onJoin: (code: string, name: string) => Promise<void>;
}) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const ready = code.length === 4 && name.trim().length > 0;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready || busy) return;
        // Joining is a tap, so it can take the phone full screen (Android; iPhones ignore it).
        enterFullscreen();
        setBusy(true);
        await onJoin(code, name);
        setBusy(false);
      }}
      style={{ minHeight: '100%', maxWidth: 440, margin: '0 auto', padding: 'max(48px, env(safe-area-inset-top)) 24px 32px', display: 'flex', flexDirection: 'column', gap: 26 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>Christmas Trivia · 2026</span>
        <h1 className="display" style={{ margin: 0, fontSize: 40, lineHeight: 1.05 }}>Operation Play</h1>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label htmlFor="code" style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>Room code</label>
        <input
          id="code"
          className="field display"
          value={code}
          onChange={(e) => setCode(cleanCode(e.target.value))}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          placeholder="ABCD"
          style={{ height: 68, textAlign: 'center', fontSize: 34, letterSpacing: 10, color: 'var(--gold)' }}
        />
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>It's on the TV.</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label htmlFor="name" style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>Your name</label>
        <input
          id="name"
          className="field"
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
          enterKeyHint="go"
          placeholder="What should the TV call you?"
          autoFocus={!!initialCode && !initialName}
        />
      </div>

      {error && (
        <p role="alert" style={{ margin: 0, color: 'var(--red)', fontWeight: 600 }}>
          {error}
        </p>
      )}

      <button type="submit" className="btn btn-primary" style={{ height: 60, fontSize: 18, marginTop: 'auto' }} disabled={!ready || busy}>
        {busy ? 'Joining…' : 'Join the game'}
      </button>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.45, background: 'var(--panel)', borderRadius: 16, padding: 16 }}>
        Phone locked or browser closed? Open this page again and you're straight back on your team.
      </p>
    </form>
  );
}
