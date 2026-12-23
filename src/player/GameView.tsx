import type { ReactNode } from 'react';
import { MECHANIC_LABEL, TIMERS } from '../lib/bank';
import { standings, useCountdown, type RoomData } from '../lib/room';
import type { Team, TeamId } from '../lib/types';
import { MECHANIC_RULE } from '../lib/mechanics';
import { useFullscreen } from '../lib/fullscreen';
import { Answering } from './Answering';
import { LobbyScene } from './LobbyScene';
import { SpeedPhone } from './SpeedPhone';
import { RevealPhone } from './RevealPhone';
import { ClimbPhone } from './ClimbPhone';
import { ANSWER_SECONDS, CHOOSE_SECONDS, TIE_SECONDS } from '../lib/climb';
import { WagerPhone } from './WagerPhone';
import { TeamScene } from './TeamScene';
import { PALETTES, SCENE_OF } from '../lib/scenery';

export interface Ctx {
  code: string;
  uid: string;
  room: RoomData;
  teamId: TeamId;
  team: Team;
  captain: boolean;
  myName: string;
  captainName: string;
  /** Leave the game for good (lobby and final screen). */
  onLeave: () => void;
}

export function GameView({ code, uid, room, team, hostButton, onLeave }: { code: string; uid: string; room: RoomData; team: TeamId | null; hostButton?: ReactNode; onLeave: () => void }) {
  const s = room.state!;
  if (!team || !room.teams[team]) {
    return (
      <Shell color="var(--line)">
        <Center>
          <span className="display" style={{ fontSize: 28 }}>You're in</span>
          <span style={{ color: 'var(--muted)' }}>The host is putting you on a team…</span>
          {hostButton}
        </Center>
      </Shell>
    );
  }
  const t = room.teams[team]!;
  const ctx: Ctx = {
    code, uid, room, teamId: team, team: t, onLeave,
    captain: t.captain === uid,
    myName: room.players[uid]?.name ?? '',
    captainName: (t.captain && room.players[t.captain]?.name) || 'your captain',
  };

  // The lobby is a full-screen illustrated scene, outside the usual frame.
  if (s.phase === 'lobby') {
    return (
      <LobbyScene
        ctx={ctx}
        fullscreenButton={
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {hostButton}
            <FullscreenButton light />
          </span>
        }
      />
    );
  }

  let body: ReactNode;
  switch (s.phase) {
    case 'intro': {
      const r = s.plan[s.round - 1];
      body = (
        <Center>
          <span className="eyebrow">Round {s.round} of {s.plan.length}</span>
          <span className="display" style={{ fontSize: 44, lineHeight: 1, color: t.color }}>{r ? MECHANIC_LABEL[r.mechanic] : ''}</span>
          {r?.multiplier > 1 && <span className="tag pop" style={{ background: 'var(--gold)' }}>Double points</span>}
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.45, color: 'var(--muted)', maxWidth: 320 }}>{r ? MECHANIC_RULE[r.mechanic] : ''}</p>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 600, maxWidth: 320 }}>
            {r?.mechanic === 'speed'
              ? 'Anyone on your team can buzz, and anyone can pick the answer. First tap counts.'
              : ctx.captain
                ? 'You are captain: your team sends ideas, you lock the answer.'
                : `Send ideas to ${ctx.captainName}. They lock the answer.`}
          </p>
        </Center>
      );
      break;
    }
    case 'question':
      body = s.question?.mechanic === 'climb' ? <ClimbPhone ctx={ctx} /> : s.question?.mechanic === 'speed' ? <SpeedPhone ctx={ctx} /> : <Answering ctx={ctx} />;
      break;
    case 'final':
      body = <Answering ctx={ctx} />;
      break;
    case 'reveal':
    case 'finalReveal':
      body = <RevealPhone ctx={ctx} />;
      break;
    case 'standings':
    case 'over':
      body = <StandingsPhone ctx={ctx} />;
      break;
    case 'climbIntro':
    case 'climbHow':
    case 'climbReady':
    case 'climbChoices':
    case 'climbReveal':
    case 'tieReveal':
      body = <ClimbPhone ctx={ctx} />;
      break;
    case 'wager':
      body = <WagerPhone ctx={ctx} />;
      break;
  }

  // In-game: the team's own night scene as a band across the top, the game on a dark sheet
  // that slides up over it.
  const stage = s.question?.stage;
  const scene = SCENE_OF[team];
  const pal = PALETTES[scene];
  const sheet = `color-mix(in srgb, ${pal.skyTop} 62%, #04070c)`;
  return (
    <div className="phone-frost" style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', maxWidth: 520, margin: '0 auto', background: sheet }}>
      <div className="scene-band" style={{ position: 'relative', height: 168, flexShrink: 0, overflow: 'hidden' }}>
        <TeamScene scene={scene} />
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(4,8,16,.78) 0%, rgba(4,8,16,.3) 50%, rgba(4,8,16,0) 100%)' }} />
        <TeamBar ctx={ctx} hostButton={hostButton} accent={pal.accent} glow={pal.glow} />
      </div>
      <div
        style={{
          position: 'relative', zIndex: 1, marginTop: -26, flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 14,
          background: sheet, borderRadius: '24px 24px 0 0', borderTop: '1px solid rgba(255,255,255,.12)', boxShadow: '0 -10px 30px rgba(0,0,0,.4)',
        }}
      >
        <Deadline
          deadline={(s.phase === 'question' && s.question?.mechanic !== 'speed') || s.phase === 'final' || s.phase === 'wager' ? s.deadline : null}
          total={s.phase === 'wager' ? 40_000 : stage ? (stage === 'choose' ? CHOOSE_SECONDS : stage === 'tie' ? TIE_SECONDS : ANSWER_SECONDS) * 1000 : TIMERS[s.question?.mechanic ?? 'closest'] * 1000}
          color={pal.accent}
        />
        <div key={s.phase + (s.question?.key ?? '')} className="enter" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {body}
        </div>
      </div>
    </div>
  );
}

export function Shell({ color, children }: { color: string; children: ReactNode }) {
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', maxWidth: 520, margin: '0 auto' }}>
      <div style={{ height: 6, background: color, flexShrink: 0 }} />
      {children}
    </div>
  );
}

export function Center({ children }: { children: ReactNode }) {
  return (
    <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center', padding: 24 }}>
      {children}
    </div>
  );
}

function TeamBar({ ctx, hostButton, accent, glow }: { ctx: Ctx; hostButton?: ReactNode; accent: string; glow: string }) {
  const { team } = ctx;
  const rows = standings(ctx.room.teams);
  const mine = rows.find((r) => r.team === ctx.teamId);
  const ord = (n: number) => (n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`);
  const tied = mine && rows.filter((r) => r.rank === mine.rank).length > 1;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '12px 16px 0 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
        <span className="display" style={{ fontSize: 26, lineHeight: 1, color: accent, textShadow: `0 0 18px ${glow}, 0 2px 0 rgba(0,0,0,.35)`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textTransform: 'uppercase' }}>
          {team.name}
        </span>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(247,243,234,.88)', textShadow: '0 1px 4px rgba(0,0,0,.6)' }}>
          {ctx.myName} · {ctx.captain ? 'captain' : 'teammate'}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        {hostButton}
        <div style={{ textAlign: 'right', textShadow: '0 1px 4px rgba(0,0,0,.6)' }}>
          <div className="display num" style={{ fontSize: 22, lineHeight: 1 }}>{(team.score ?? 0).toLocaleString('en-US')}</div>
          {mine && rows.length > 1 && <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', color: 'rgba(247,243,234,.85)', marginTop: 3 }}>{tied ? 'TIED ' : ''}{ord(mine.rank)} PLACE</div>}
        </div>
        <span style={{ marginTop: -10 }}><FullscreenButton light /></span>
      </div>
    </div>
  );
}

function FullscreenButton({ light }: { light?: boolean }) {
  const fs = useFullscreen();
  if (!fs.supported) return null;
  return (
    <button
      onClick={fs.toggle}
      aria-label={fs.active ? 'Exit full screen' : 'Full screen'}
      title={fs.active ? 'Exit full screen' : 'Full screen'}
      style={{ width: 44, height: 44, marginRight: -10, border: 0, background: 'transparent', color: light ? 'rgba(247,243,234,.85)' : 'var(--muted)', display: 'grid', placeItems: 'center' }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {fs.active ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
      </svg>
    </button>
  );
}

function Deadline({ deadline, total, color }: { deadline: number | null; total: number; color: string }) {
  const left = useCountdown(deadline);
  if (!deadline) return <div style={{ height: 4, margin: '0 20px' }} />;
  const f = Math.max(0, Math.min(1, left / total));
  return (
    <div style={{ margin: '0 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ flexGrow: 1, height: 4, background: 'var(--panel-2)', borderRadius: 2 }}>
        <div style={{ width: `${f * 100}%`, height: '100%', background: left < 5000 ? 'var(--red)' : color, borderRadius: 2, transition: 'width 100ms linear' }} />
      </div>
      <span className="num" style={{ fontSize: 14, fontWeight: 700, width: 30, textAlign: 'right', color: left < 5000 ? 'var(--red)' : 'var(--text)' }}>{Math.ceil(left / 1000)}</span>
    </div>
  );
}

function StandingsPhone({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const rows = standings(ctx.room.teams);
  const mine = rows.find((r) => r.team === ctx.teamId);
  const over = s.phase === 'over';
  const won = over && mine?.rank === 1;
  const ord = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
  return (
    <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 16, padding: '18px 20px 28px', background: won ? `radial-gradient(circle at 50% 30%, color-mix(in srgb, ${ctx.team.color} 45%, transparent), transparent 70%)` : undefined }}>
      <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 4, padding: '20px 0' }}>
        <span className="eyebrow">{over ? 'Final result' : `After round ${s.round}`}</span>
        <span className="display" style={{ fontSize: 72, lineHeight: 1, color: ctx.team.color }}>{mine ? ord(mine.rank) : '—'}</span>
        <span style={{ fontSize: 18, fontWeight: 600 }}>{won ? 'Champions!' : `${(mine?.score ?? 0).toLocaleString('en-US')} points`}</span>
      </div>
      {rows.map((r) => {
        const tm = ctx.room.teams[r.team]!;
        return (
          <div key={r.team} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 16, background: r.team === ctx.teamId ? `color-mix(in srgb, ${tm.color} 16%, var(--panel))` : 'var(--panel)' }}>
            <span className="display" style={{ width: 24, color: 'var(--muted)' }}>{r.rank}</span>
            <span style={{ flexGrow: 1, fontWeight: 700, color: tm.color }}>Team {tm.name}</span>
            <span className="num" style={{ fontWeight: 800 }}>{r.score.toLocaleString('en-US')}</span>
          </div>
        );
      })}
      {over ? (
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Stay here to play again</p>
          <button className="btn btn-ghost" onClick={ctx.onLeave}>Leave game</button>
        </div>
      ) : (
        <p style={{ margin: 'auto 0 0', textAlign: 'center', fontSize: 14, color: 'var(--faint)' }}>Eyes on the TV</p>
      )}
    </div>
  );
}
