import { useState, type ReactNode } from 'react';
import { activeTeams, members } from '../lib/room';
import { PALETTES, SCENE_OF } from '../lib/scenery';
import { rename } from './api';
import type { Ctx } from './GameView';
import { TeamScene } from './TeamScene';

/**
 * Phone lobby: the team's illustrated night scene fills the screen, with the team name as a
 * poster title over it, the roster as chips, and a quiet "waiting on the host" line.
 */
export function LobbyScene({ ctx, fullscreenButton }: { ctx: Ctx; fullscreenButton: ReactNode }) {
  const scene = SCENE_OF[ctx.teamId];
  const pal = PALETTES[scene];
  const list = members(ctx.team, ctx.room.players);
  const teamCount = activeTeams(ctx.room.teams).length;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(ctx.myName);

  const title = ctx.team.name.toUpperCase();
  // Poster type: as big as the screen allows for the name's length.
  const vw = Math.min(26, 88 / (Math.max(4, title.length) * 0.64));
  const chip = {
    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 999, fontSize: 14, fontWeight: 600,
    background: 'rgba(10,16,20,.55)', border: '1px solid rgba(255,255,255,.18)', WebkitBackdropFilter: 'blur(8px)', backdropFilter: 'blur(8px)',
  } as const;

  return (
    <div style={{ position: 'relative', height: '100dvh', minHeight: 520, overflow: 'hidden', color: '#F7F3EA' }}>
      <TeamScene scene={scene} />
      <div
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(4,8,12,.55) 0%, rgba(4,8,12,0) 18%, rgba(4,8,12,0) 52%, rgba(4,8,12,.78) 72%, rgba(4,8,12,.94) 100%)' }}
      />

      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'max(14px, env(safe-area-inset-top)) 16px 0' }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.24em', color: 'rgba(247,243,234,.85)' }}>OPERATION PLAY</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={ctx.onLeave}
            style={{ background: 'none', border: 0, color: 'rgba(247,243,234,.85)', fontSize: 13, fontWeight: 600, textDecoration: 'underline', padding: '0 4px', minHeight: 44, whiteSpace: 'nowrap' }}
          >
            Leave game
          </button>
          {fullscreenButton}
        </span>
      </div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '0 20px max(22px, env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 520, margin: '0 auto' }}>
        <div className="enter" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.26em', color: 'rgba(247,243,234,.8)' }}>YOU'RE ON</span>
          <span
            className="display"
            style={{
              fontSize: `min(${vw.toFixed(1)}vw, ${Math.round(vw * 4.3)}px)`, fontWeight: 800, lineHeight: 0.88, letterSpacing: '-.02em',
              color: pal.accent, textShadow: `0 0 28px ${pal.glow}, 0 2px 0 rgba(0,0,0,.35)`, overflowWrap: 'anywhere',
            }}
          >
            {title}
          </span>
          <span className="display" style={{ fontSize: 18, fontWeight: 500, color: 'rgba(247,243,234,.9)', marginTop: 2 }}>{pal.tag}</span>
        </div>

        <div className="enter" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, animationDelay: '.15s' }}>
          {list.map((p) =>
            p.captain ? (
              <span key={p.uid} style={{ ...chip, fontWeight: 700, background: pal.accent, color: '#0A0F14', border: 0, opacity: p.online === false ? 0.6 : 1 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" /></svg>
                {p.name}{p.uid === ctx.uid ? ' (you)' : ''} · Captain
              </span>
            ) : (
              <span key={p.uid} style={{ ...chip, opacity: p.online === false ? 0.55 : 1 }}>
                {p.name}{p.uid === ctx.uid ? ' (you)' : ''}
              </span>
            ),
          )}
        </div>

        <p className="enter" style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: 'rgba(247,243,234,.8)', animationDelay: '.22s' }}>
          {ctx.captain ? 'You lock in the team’s answers. Teammates send you ideas.' : `${ctx.captainName} locks in answers. You send ideas.`}
        </p>

        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void rename(ctx.code, name);
              setEditing(false);
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <label htmlFor="rename" className="sr-only">Your name</label>
            <input id="rename" className="field" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoFocus style={{ background: 'rgba(10,16,20,.75)' }} />
            <button className="btn btn-primary" type="submit" style={{ background: pal.accent, borderColor: pal.accent }}>Save</button>
          </form>
        ) : (
          <div className="enter" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,.14)', paddingTop: 6, animationDelay: '.3s' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'rgba(247,243,234,.8)' }}>
              <span className="sc-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: '#3DBE7A' }} />
              {teamCount} teams in · waiting on the host
            </span>
            <button
              type="button"
              onClick={() => {
                setName(ctx.myName);
                setEditing(true);
              }}
              style={{ background: 'none', border: 0, color: 'rgba(247,243,234,.85)', fontSize: 13, fontWeight: 600, textDecoration: 'underline', padding: '12px 0', minHeight: 44 }}
            >
              Rename me
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
