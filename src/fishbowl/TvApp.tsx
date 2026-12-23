import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ensureUser } from '../lib/firebase';
import { Stage } from '../host/Stage';
import * as g from './game';
import { cleanCode, joinLink, useBowl } from './net';
import { sounds, unlock } from './sound';
import { Clock, Face, Person, Qr, Ring, teamName, TvPond, useFishBowlPage, useNow, useRise } from './ui';

/** An optional big screen. It only watches: the phones run the game, so it can come and go. */
export default function TvApp() {
  const [code, setCode] = useState(() => cleanCode(new URLSearchParams(location.search).get('code') ?? ''));
  const [ready, setReady] = useState(false);
  const live = code.length === 4 && ready;
  const { state: s, players, loaded } = useBowl(live ? code : null);
  const round = s && s.phase !== 'over' ? s.round : 1;
  useFishBowlPage('Fish Bowl · TV', round);
  useEffect(() => {
    void ensureUser().then(() => setReady(true));
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  useEffect(() => {
    if (live && loaded && s) history.replaceState(null, '', `/fishbowl/tv?code=${code}`);
  }, [live, loaded, s, code]);
  const on = live && s;
  return (
    <div className="fb">
      <Stage bleed>
        <TvPond round={round} cx={!on || s.phase === 'lobby' ? 850 : 640} />
        <div key={on ? s.phase + s.round + (s.phase === 'ready' ? s.turn?.no : '') : 'open'} className="fb-in" style={{ position: 'absolute', inset: 0 }}>
          {!on ? <Open code={code} onCode={setCode} missing={live && loaded && !s} /> : <Show code={code} s={s} players={players} />}
        </div>
      </Stage>
    </div>
  );
}

const box = (x: number, y: number, w: number, extra = {}) => ({ position: 'absolute' as const, left: x, top: y, width: w, ...extra });

function Open({ code, onCode, missing }: { code: string; onCode: (c: string) => void; missing: boolean }) {
  return (
    <>
      <div style={box(520, 30, 660)}><Ring size={660} /></div>
      <h1 className="t" style={box(64, 72, 500, { fontSize: 136, lineHeight: 1.02 })}>Fish<br />Bowl</h1>
      <p style={box(68, 372, 420, { fontSize: 26, lineHeight: 1.4 })}>Create a lobby on a phone at {location.host}/fishbowl, then type its code here.</p>
      <label htmlFor="tvcode" className="sr-only">Room code</label>
      <input id="tvcode" className="fb-field" placeholder="CODE" value={code} autoFocus autoComplete="off" spellCheck={false} onChange={(e) => onCode(cleanCode(e.target.value))} style={{ ...box(64, 526, 260), height: 84, fontSize: 44, letterSpacing: '.12em', textAlign: 'center' }} />
      {missing && <p role="alert" style={box(68, 624, 460, { fontSize: 24, fontWeight: 900 })}>No game with that code.</p>}
    </>
  );
}

function Show({ code, s, players }: { code: string; s: g.State; players: g.Players }) {
  const now = useNow(s.phase === 'turn');
  const t = s.turn;
  const got = s.phase === 'turn' ? t?.got.length ?? 0 : 0;
  useRise(got, sounds.got);
  useRise(s.phase === 'lobby' ? Object.keys(players).length : 0, sounds.drop);
  const lead = t?.startsAt ? Math.ceil((t.startsAt - now) / 1000) : 0;
  const left = t?.deadline ? Math.max(0, t.deadline - now) : t?.ms ?? 0;
  const secs = Math.ceil(left / 1000);
  const cue = useCallback(() => (s.phase !== 'turn' ? undefined : lead > 0 ? sounds.count() : secs === 0 ? sounds.time() : secs <= 10 ? sounds.tick() : undefined), [s.phase, lead, secs]);
  useEffect(() => cue(), [cue]);
  useEffect(() => {
    if (s.phase === 'roundEnd') sounds.round();
    if (s.phase === 'over') sounds.win();
  }, [s.phase]);

  if (s.phase === 'lobby') {
    return (
      <>
        <h1 className="t" style={box(64, 48, 500, { fontSize: 84, lineHeight: 1.02 })}>Fish Bowl</h1>
        <div className="fb-card" style={box(64, 154, 300, { padding: 18 })}><Qr text={joinLink(code)} size={258} /></div>
        <p style={box(64, 466, 440, { fontSize: 26, lineHeight: 1.3 })}>Scan to join, or go to {location.host}/fishbowl</p>
        <div className="t" style={box(64, 546, 440, { fontSize: 72, letterSpacing: '.1em' })}>{code}</div>
        <Rosters players={players} />
      </>
    );
  }
  if (s.phase === 'write') {
    const ids = Object.keys(players);
    const inBowl = ids.reduce((n, u) => n + Math.min(s.words, players[u].n ?? 0), 0);
    return (
      <>
        <Title over={`Room ${code}`} text="Write your words" />
        <div style={box(370, 82, 540)}><Ring size={540} kinds={['red', 'gold', 'black']}><Big n={inBowl} sub={`of ${ids.length * s.words} in`} /></Ring></div>
        <div style={box(140, 634, 1000, { display: 'flex', justifyContent: 'center', gap: 22, flexWrap: 'wrap' })}>
          {ids.filter((u) => (players[u].n ?? 0) < s.words).slice(0, 8).map((u) => <span key={u} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 22 }}><Face koi={players[u].koi} size={56} />{players[u].name}</span>)}
        </div>
      </>
    );
  }
  if (s.phase === 'over') {
    const w = g.winner(s);
    const heroes = g.teamPlayers(players, w ?? 0).concat(w == null ? g.teamPlayers(players, 1) : []);
    const size = Math.min(230, 1100 / Math.max(1, heroes.length));
    return (
      <>
        <h1 className="t fb-slap" style={box(0, 58, 1280, { fontSize: 100, textAlign: 'center' })}>{w == null ? 'It’s a tie' : `${teamName(w)} win`}</h1>
        <div style={box(40, 230, 1200, { display: 'flex', justifyContent: 'center', gap: 10 })}>
          {heroes.map((u, i) => <div key={u} className="fb-swimin" style={{ width: size, textAlign: 'center', fontSize: 24, fontWeight: 900, animationDelay: `${0.3 + i * 0.18}s`, overflowWrap: 'anywhere' }}><Face koi={players[u].koi} size={size * 0.94} className="fb-bob" />{players[u].name}</div>)}
        </div>
        <Score s={s} t={0} x={330} y={496} /><Score s={s} t={1} x={694} y={496} />
      </>
    );
  }
  const giver = t ? players[t.giver] : undefined;
  const round = g.ROUNDS[s.round - 1];
  const last = s.phase !== 'ready' ? t?.got[t.got.length - 1] : undefined;
  let middle: ReactNode;
  if (s.phase === 'roundEnd') middle = <Big n="Empty" sub="The bowl" small />;
  else if (s.phase === 'ready') middle = <Face koi={giver?.koi} size={216} className="fb-bob" />;
  else if (lead > 0) middle = <span key={lead} className="t fb-slap" style={{ fontSize: 170, lineHeight: 1, display: 'block' }}>{lead}</span>;
  else middle = <Clock ms={left} total={t?.ms ?? 1} size={214} />;
  const next = g.ROUNDS[s.round];
  return (
    <>
      <Title over={`Round ${s.round} of 3`} text={round.name} />
      {t && (
        <div style={box(824, 40, 400, { textAlign: 'right' })}>
          <div style={{ fontSize: 32, fontWeight: 900, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, lineHeight: 1.1 }}>
            <span>{giver?.name ?? 'Someone'} {s.phase === 'turn' ? round.now : s.phase === 'ready' ? 'is up' : 'got the last word'}</span>
            {s.phase !== 'ready' && <Face koi={giver?.koi} size={84} flip />}
          </div>
          {s.phase !== 'roundEnd' && <div style={{ fontSize: 24, marginTop: 6 }}>{teamName(t.team)} guess</div>}
        </div>
      )}
      <div style={box(320, 32, 640)}>
        {last && s.phase === 'turn' && <span key={last.id + got} className="fb-ripple" style={{ inset: 60, color: t?.team ? '#17213d' : '#e63a24' }} />}
        <Ring size={640} round={s.round} seconds={s.phase === 'turn' && left < 10_000 ? 14 : 36}>{middle}</Ring>
      </div>
      <Score s={s} t={0} x={56} y={250} /><Score s={s} t={1} x={968} y={250} />
      <div style={box(290, 632, 700, { textAlign: 'center' })}>
        <span key={last ? last.id + got : 'info'} className="fb-card fb-slap" style={{ display: 'inline-block', padding: '8px 26px 10px', fontSize: 28, fontWeight: 900 }}>
          {s.phase === 'roundEnd' ? (next ? `Same words again. Next: ${next.name}` : 'That’s all three rounds') : s.phase === 'ready' ? round.rule : last ? `Got it: ${last.text}` : `${g.wordsLeft(s)} words left`}
        </span>
      </div>
      {s.phase === 'turn' && last && <p style={box(968, 480, 256, { fontSize: 24, textAlign: 'right' })}>{g.wordsLeft(s)} words left</p>}
    </>
  );
}

const Title = ({ over, text }: { over: string; text: string }) => (
  <div style={box(56, 36, 460)}>
    <div style={{ fontSize: 26, fontWeight: 900 }}>{over}</div>
    <h1 className="t" style={{ fontSize: 56 }}>{text}</h1>
  </div>
);

const Big = ({ n, sub, small }: { n: ReactNode; sub: string; small?: boolean }) => (
  <div style={{ textAlign: 'center' }}>
    {small && <div style={{ fontSize: 26 }}>{sub}</div>}
    <div className="t" style={{ fontSize: small ? 60 : 96 }}>{n}</div>
    {!small && <div style={{ fontSize: 26 }}>{sub}</div>}
  </div>
);

function Score({ s, t, x, y }: { s: g.State; t: g.TeamIdx; x: number; y: number }) {
  return (
    <div className={`fb-team${t}`} style={box(x, y, 256, { padding: '20px 26px', border: '3px solid var(--ink)', borderRadius: 6, textAlign: t ? 'right' : 'left' })}>
      <div style={{ fontSize: 28, fontWeight: 900 }}>{teamName(t)}</div>
      <div key={s.scores[t]} className="t fb-slap" style={{ fontSize: 104, lineHeight: 1.1 }}>{s.scores[t]}</div>
    </div>
  );
}

function Rosters({ players }: { players: g.Players }) {
  return (
    <div style={box(560, 56, 664, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 })}>
      {([0, 1] as const).map((t) => {
        const ids = g.teamPlayers(players, t);
        const size = ids.length > 6 ? 60 : 84;
        return (
          <section key={t} className={`fb-team${t}`} style={{ border: '3px solid var(--ink)', borderRadius: 6, padding: '18px 20px', height: 608, overflow: 'hidden' }}>
            <h2 className="t" style={{ fontSize: 36, marginBottom: 10 }}>{teamName(t)}</h2>
            {ids.map((u) => <div key={u} className="fb-person fb-in" style={{ fontSize: 26, minHeight: size * 0.86, gap: 14 }}><Person p={players[u]} size={size} /></div>)}
          </section>
        );
      })}
    </div>
  );
}
