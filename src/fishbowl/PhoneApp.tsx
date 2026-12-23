import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { haptics, keepAwake } from '../lib/device';
import { serverNow } from '../lib/firebase';
import { enterFullscreen, exitFullscreen, useFullscreen } from '../lib/fullscreen';
import { KOI } from './characters';
import * as g from './game';
import * as net from './net';
import { isMuted, setMuted, sounds, unlock } from './sound';
import { Clock, Face, koiName, Person, PhonePond, Qr, Ring, teamName, useFishBowlPage, useNow, useRise, useTurnGuard } from './ui';

type Seat = { code: string; uid: string };

export default function PhoneApp() {
  const urlCode = net.cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  const [seat, setSeat] = useState<Seat | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const code = urlCode || net.savedRoom();
    let live = true;
    (code ? net.rejoin(code) : Promise.resolve(null))
      .catch(() => null)
      .then((r) => {
        if (!live) return;
        setSeat(r);
        setChecking(false);
      });
    return () => {
      live = false;
    };
  }, [urlCode]);

  useEffect(() => {
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const enter = useCallback((s: Seat) => {
    history.replaceState(null, '', `/fishbowl?code=${s.code}`);
    setSeat(s);
  }, []);
  const out = useCallback(() => {
    net.forgetRoom();
    history.replaceState(null, '', '/fishbowl');
    setSeat(null);
  }, []);

  if (checking) return <Shell round={1}><Loading /></Shell>;
  if (!seat) return <Home code={urlCode} onIn={enter} />;
  return <Game key={seat.code} seat={seat} onOut={out} />;
}

function Shell({ round, children, still, keyed }: { round: number; children: ReactNode; still?: boolean; keyed?: string }) {
  useFishBowlPage('Fish Bowl', round);
  return (
    <div className="fb">
      <PhonePond round={round} still={still} />
      <main key={keyed} className="fb-phone">{children}</main>
    </div>
  );
}

/** Android only: iPhone browsers don't let a page go full screen, so there it isn't shown. */
function FullScreen() {
  const { supported, active, toggle } = useFullscreen();
  if (!supported) return null;
  return (
    <button type="button" className="fb-icon" onClick={toggle} aria-label={active ? 'Exit full screen' : 'Full screen'}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={active ? 'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6' : 'M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6'} />
      </svg>
    </button>
  );
}

const Loading = () => (
  <div style={{ margin: 'auto' }}>
    <Ring size={200} disc={false} seconds={6} />
    <span className="sr-only">Loading</span>
  </div>
);

// ---------- Before a game ----------

function Home({ code: urlCode, onIn }: { code: string; onIn: (s: Seat) => void }) {
  const [name, setName] = useState(net.savedName);
  const [code, setCode] = useState(urlCode);
  const [koi, setKoi] = useState(() => {
    const saved = localStorage.getItem('fishbowl:koi');
    return saved ? Number(saved) : Math.floor(Math.random() * KOI.length);
  });
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async (fn: () => Promise<Seat>) => {
    if (!name.trim()) return setError('Enter your name first.');
    enterFullscreen(); // has to happen inside the tap
    setBusy(true);
    setError('');
    localStorage.setItem('fishbowl:koi', String(koi));
    try {
      onIn(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      setBusy(false);
    }
  };
  const invited = urlCode.length === 4;
  return (
    <Shell round={1}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h1 className="t" style={{ fontSize: 'min(17vw, 76px)', lineHeight: 0.98, marginTop: 8 }}>Fish<br />Bowl</h1>
        <FullScreen />
      </div>
      <div style={{ alignSelf: 'center', margin: '-12px 0 -6px' }}>
        <Ring size={248}>
          <button type="button" onClick={() => setPicking(true)} aria-label={`Your koi is ${koiName(koi)}. Change it`} style={{ border: 0, background: 'none', padding: 0 }}>
            <Face koi={koi} size={112} className="fb-bob" />
          </button>
        </Ring>
      </div>
      <button type="button" className="fb-link" style={{ marginTop: -14 }} onClick={() => setPicking(true)}>You’re {koiName(koi)}. Change koi</button>
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (invited || code.length === 4) void go(() => net.join(invited ? urlCode : code, name, koi));
          else void go(() => net.createRoom(name, koi));
        }}
      >
        <label htmlFor="name" style={{ fontSize: 17, fontWeight: 900 }}>Your name</label>
        <input id="name" className="fb-field" value={name} maxLength={20} autoComplete="nickname" onChange={(e) => setName(e.target.value)} style={{ marginTop: -8 }} />
        {error && <p role="alert" className="fb-card" style={{ padding: 12, fontWeight: 900 }}>{error}</p>}
        {invited ? (
          <button className="fb-btn" disabled={busy}>Join game {urlCode}</button>
        ) : (
          <>
            <button type="button" className="fb-btn" disabled={busy} onClick={() => void go(() => net.createRoom(name, koi))}>Create a lobby</button>
            <div style={{ display: 'flex', gap: 10 }}>
              <label htmlFor="code" className="sr-only">Room code</label>
              <input id="code" className="fb-field" placeholder="Room code" value={code} onChange={(e) => setCode(net.cleanCode(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false} style={{ flex: 1, minWidth: 0, fontSize: 20 }} />
              <button className="fb-btn alt" style={{ width: 104 }} disabled={busy || code.length !== 4}>Join</button>
            </div>
          </>
        )}
      </form>
      {picking && <KoiSheet mine={koi} used={new Set()} onPick={setKoi} onClose={() => setPicking(false)} />}
    </Shell>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fb-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="t" style={{ fontSize: 24 }}>{title}</h2>
          <button className="fb-link" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function KoiSheet({ mine, used, onPick, onClose }: { mine: number; used: Set<number | undefined>; onPick: (i: number) => void; onClose: () => void }) {
  return (
    <Sheet title="Pick your koi" onClose={onClose}>
      <div className="fb-pick">
        {KOI.map((k, i) => (
          <button key={k.name} type="button" aria-pressed={i === mine} disabled={used.has(i)} onClick={() => { onPick(i); haptics.tap(); onClose(); }}>
            <Face koi={i} size={72} />
            {k.name}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

// ---------- In a game ----------

interface View {
  code: string;
  uid: string;
  s: g.State;
  players: g.Players;
  me: g.Player;
  isHost: boolean;
  hostName: string;
  act: (rule: (s: g.State) => g.State) => Promise<void>;
  menu: () => void;
}

function Game({ seat: { code, uid }, onOut }: { seat: Seat; onOut: () => void }) {
  const room = net.useBowl(code);
  const { state: s, players, hostUid } = room;
  const me = players[uid] as g.Player | undefined;
  const [menu, setMenu] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => keepAwake(), []);
  useTurnGuard(code, s, players);

  const seen = useRef(false);
  useEffect(() => {
    if (me) seen.current = true;
    else if (seen.current && room.loaded) onOut(); // removed by the host
  }, [me, room.loaded, onOut]);

  const act = useCallback(
    async (rule: (s: g.State) => g.State) => {
      setProblem('');
      try {
        await net.act(code, rule);
      } catch {
        setProblem('That didn’t go through. Check your connection and try again.');
      }
    },
    [code],
  );

  if (!room.loaded || !s || !me) return <Shell round={1}><Loading /></Shell>;
  const v: View = { code, uid, s, players, me, isHost: hostUid === uid, hostName: players[hostUid ?? '']?.name ?? 'the host', act, menu: () => setMenu(true) };
  const giver = s.turn?.giver === uid;
  return (
    <Shell round={s.phase === 'over' ? 1 : s.round} still={s.phase === 'turn'} keyed={s.phase + (s.turn?.no ?? '') + s.round}>
      {s.phase === 'lobby' && <Lobby v={v} />}
      {s.phase === 'write' && <Write v={v} />}
      {(s.phase === 'ready' || s.phase === 'turn' || s.phase === 'roundEnd') && (giver ? <Giver v={v} /> : <Watcher v={v} />)}
      {s.phase === 'over' && <Over v={v} />}
      {problem && <p role="alert" className="fb-card" style={{ position: 'fixed', left: 20, right: 20, bottom: 20, zIndex: 50 }}>{problem}</p>}
      <HostGone v={v} hostUid={hostUid} />
      {menu && <Menu v={v} onClose={() => setMenu(false)} onLeave={() => { void net.leave(code, uid).catch(() => {}); exitFullscreen(); onOut(); }} />}
    </Shell>
  );
}

/** If the host's phone has been gone a while, anyone can take over. */
function HostGone({ v, hostUid }: { v: View; hostUid: string | null }) {
  const host = v.players[hostUid ?? ''];
  const gone = !v.isHost && (!host || host.online === false);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!gone) return setShow(false);
    const h = setTimeout(() => setShow(true), 12_000);
    return () => clearTimeout(h);
  }, [gone]);
  if (!show) return null;
  return (
    <div className="fb-card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <span style={{ flex: 1 }}>{host ? `${host.name}’s phone dropped off.` : 'The host left.'}</span>
      <button className="fb-btn small" style={{ width: 132 }} onClick={() => void net.takeOverHosting(v.code).catch(() => {})}>Host instead</button>
    </div>
  );
}

function Bar({ v, left }: { v: View; left: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <div style={{ minWidth: 0 }}>{left}</div>
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
        <FullScreen />
        <button className="fb-link" onClick={v.menu}>Menu</button>
      </div>
    </div>
  );
}

function Lobby({ v }: { v: View }) {
  const { code, uid, s, players, me, isHost } = v;
  const [picking, setPicking] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mixed, setMixed] = useState(0);
  useEffect(() => {
    if (!mixed) return;
    const id = setTimeout(() => setMixed(0), 2500);
    return () => clearTimeout(id);
  }, [mixed]);
  const link = net.joinLink(code);
  const count = Object.keys(players).length;
  useRise(count, sounds.drop);
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Fish Bowl', text: `Join my Fish Bowl game. Code ${code}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      /* closed the share sheet */
    }
  };
  const mix = () => {
    void net.setTeams(code, g.mixTeams(players)).then(() => setMixed((n) => n + 1)).catch(() => {});
    haptics.lock();
  };
  const problem = g.startProblem(players);
  const used = new Set(Object.entries(players).filter(([u]) => u !== uid).map(([, p]) => p.koi));
  return (
    <>
      <Bar v={v} left={<><div style={{ fontSize: 16 }}>Room code</div><h1 className="t" style={{ fontSize: 46, letterSpacing: '.08em' }}>{code}</h1></>} />
      <div className="fb-card" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <Qr text={link} size={118} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 17, lineHeight: 1.3 }}>Friends scan this to join.</span>
          <button className="fb-btn small" onClick={() => void share()}>{copied ? 'Link copied' : 'Send link'}</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        {([0, 1] as const).map((t) => (
          <section key={t} className={`fb-team${t}`} style={{ border: '3px solid var(--ink)', borderRadius: 6, padding: '10px 8px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h2 className="t" style={{ fontSize: 19, padding: '0 4px 4px' }}>{teamName(t)}</h2>
            {g.teamPlayers(players, t).map((u) => (
              <button key={u} className="fb-person fb-in" disabled={u !== uid && !isHost} style={{ opacity: 1, background: u === uid ? 'rgba(255,255,255,.18)' : undefined }} onClick={() => (u === uid ? setPicking(true) : setWho(u))}>
                <Person p={players[u]} note={u === uid ? 'You. Change koi' : undefined} />
              </button>
            ))}
            {me.team !== t && <button className="fb-link" onClick={() => void net.switchTeam(code, uid, t)}>Join this team</button>}
          </section>
        ))}
      </div>
      {isHost ? (
        <>
          <button className="fb-link" onClick={mix} disabled={count < 2} aria-live="polite">{mixed ? 'New teams! Mix again' : 'Mix up the teams'}</button>
          <div className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 17, fontWeight: 900, lineHeight: 1.25 }}>Words each person writes</span>
              <button className="fb-step" aria-label="Fewer words" disabled={s.words <= g.WORDS.min} onClick={() => void v.act((x) => ({ ...x, words: Math.max(g.WORDS.min, x.words - 1) }))}>−</button>
              <output className="t" style={{ fontSize: 34, width: 34, textAlign: 'center' }}>{s.words}</output>
              <button className="fb-step" aria-label="More words" disabled={s.words >= g.WORDS.max} onClick={() => void v.act((x) => ({ ...x, words: Math.min(g.WORDS.max, x.words + 1) }))}>+</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span id="secs" style={{ fontSize: 17, fontWeight: 900 }}>Seconds per turn</span>
              <div className="fb-seg" role="group" aria-labelledby="secs">
                {g.SECONDS.map((n) => <button key={n} aria-pressed={s.seconds === n} onClick={() => void v.act((x) => ({ ...x, seconds: n }))}>{n}</button>)}
              </div>
            </div>
          </div>
          <button className="fb-btn" style={{ marginTop: 'auto' }} disabled={!!problem} onClick={() => void v.act((x) => (x.phase === 'lobby' ? { ...x, phase: 'write', phaseAt: serverNow() } : x))}>{problem ?? 'Start writing words'}</button>
        </>
      ) : (
        <p className="fb-card fb-note" style={{ marginTop: 'auto' }}>{v.hostName} starts the game when everyone’s in. You’ll each write {s.words} {s.words === 1 ? 'word' : 'words'}.</p>
      )}
      {picking && <KoiSheet mine={me.koi ?? 0} used={used} onPick={(i) => { localStorage.setItem('fishbowl:koi', String(i)); void net.setKoi(code, uid, i); }} onClose={() => setPicking(false)} />}
      {who && players[who] && (
        <Sheet title={players[who].name} onClose={() => setWho(null)}>
          <button className="fb-btn" onClick={() => { void net.switchTeam(code, who, players[who].team ? 0 : 1); setWho(null); }}>Move to {teamName(players[who].team ? 0 : 1)}</button>
          <button className="fb-btn alt" onClick={() => { void net.removePlayer(code, who); setWho(null); }}>Remove from the game</button>
        </Sheet>
      )}
    </>
  );
}

function Write({ v }: { v: View }) {
  const { code, uid, s, players, isHost } = v;
  const mine = net.useMyWords(code, uid);
  const [text, setText] = useState('');
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ids = Object.keys(players);
  const total = ids.length * s.words;
  const inBowl = ids.reduce((n, u) => n + Math.min(s.words, players[u].n ?? 0), 0);
  const waiting = ids.filter((u) => (players[u].n ?? 0) < s.words);
  const done = mine.length >= s.words && slot == null;
  const i = slot ?? mine.length;
  const drop = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await net.putWord(code, uid, i, text, mine);
      sounds.drop();
      haptics.lock();
      setText('');
      setSlot(null);
      if (i + 1 < s.words) input.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const problem = g.startProblem(players);
  return (
    <>
      <Bar v={v} left={<h1 className="t" style={{ fontSize: 'min(7vw, 30px)' }}>{done ? 'Your words are in' : 'Release a word'}</h1>} />
      {!done && (
        <form onSubmit={(e) => { e.preventDefault(); void drop(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label htmlFor="word" style={{ fontSize: 18, lineHeight: 1.35 }}>A person, place or thing everyone knows. Word {i + 1} of {s.words}.</label>
          <input ref={input} id="word" className="fb-field" value={text} maxLength={40} autoComplete="off" enterKeyHint="send" onChange={(e) => { setText(e.target.value); setError(''); }} autoFocus />
          {error && <p role="alert" className="fb-card fb-in" style={{ padding: 12, fontWeight: 900 }}>{error}</p>}
          <button className="fb-btn" disabled={busy || !g.wordKey(text)}>{slot == null ? 'Into the pond' : 'Save the change'}</button>
        </form>
      )}
      {mine.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {mine.map((w, j) => (
            <button key={j} className="fb-in" onClick={() => { setSlot(j); setText(w.text); setError(''); }} aria-label={`Change ${w.text}`} style={{ minHeight: 44, padding: '6px 14px', border: '3px solid var(--ink)', borderRadius: 6, background: slot === j ? '#ffd35c' : 'var(--paper)', color: 'var(--ink)', font: '900 17px var(--text-font)', overflowWrap: 'anywhere' }}>{w.text}</button>
          ))}
        </div>
      )}
      {done && <p style={{ fontSize: 17 }}>Tap a word to change it.</p>}
      <div style={{ margin: 'auto', display: 'grid', placeItems: 'center', gap: 4 }}>
        <Ring size={230} kinds={['red', 'gold', 'black']}>
          <div style={{ textAlign: 'center' }}>
            <div className="t" style={{ fontSize: 40 }}>{inBowl}</div>
            <div style={{ fontSize: 16 }}>of {total} in</div>
          </div>
        </Ring>
      </div>
      {waiting.length > 0 && (
        <p className="fb-card fb-note">Still writing: {waiting.map((u) => (u === uid ? 'you' : players[u].name)).join(', ')}</p>
      )}
      {isHost && (
        <button className={`fb-btn ${waiting.length ? 'alt' : ''}`} disabled={!!problem || inBowl < 2} onClick={() => void v.act((x) => g.startGame(x, players, serverNow()))}>
          {problem ?? (waiting.length ? 'Start without the rest' : 'Start the game')}
        </button>
      )}
    </>
  );
}

function Scores({ s, me }: { s: g.State; me: g.TeamIdx }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {([0, 1] as const).map((t) => (
        <div key={t} className={`fb-team${t}`} style={{ border: '3px solid var(--ink)', borderRadius: 6, padding: '6px 12px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.15 }}>{teamName(t)}{t === me && <span style={{ display: 'block', fontSize: 14 }}>Your team</span>}</span>
          <span key={s.scores[t]} className="t fb-slap" style={{ fontSize: 34 }}>{s.scores[t]}</span>
        </div>
      ))}
    </div>
  );
}

const RoundTitle = ({ s }: { s: g.State }) => (
  <>
    <div style={{ fontSize: 16, fontWeight: 900 }}>Round {s.round} of 3</div>
    <h1 className="t" style={{ fontSize: 28 }}>{g.ROUNDS[s.round - 1].name}</h1>
  </>
);

/** Countdown and last-ten-seconds sounds, for the phone that is running the clock. */
function useTurnSounds(s: g.State, now: number, on: boolean) {
  const last = useRef('');
  const t = s.turn;
  useEffect(() => {
    if (!on || s.phase !== 'turn' || !t?.startsAt || !t.deadline) return;
    const lead = Math.ceil((t.startsAt - now) / 1000);
    const left = Math.ceil((t.deadline - now) / 1000);
    const cue = lead > 0 ? `c${lead}` : left <= 0 ? 'time' : left <= 10 ? `t${left}` : 'go';
    if (cue === last.current) return;
    const first = last.current === '';
    last.current = cue;
    if (cue[0] === 'c') sounds.count();
    else if (cue === 'go') { if (!first) sounds.go(); }
    else if (cue === 'time') { sounds.time(); haptics.alert(); }
    else sounds.tick();
  }, [now, s.phase, t?.startsAt, t?.deadline, on]);
}

function Giver({ v }: { v: View }) {
  const { code, s, players } = v;
  const t = s.turn!;
  const words = net.useBowlWords(code, true, t.no);
  const now = useNow(s.phase === 'turn');
  useTurnSounds(s, now, true);
  const round = g.ROUNDS[s.round - 1];
  if (s.phase === 'roundEnd') return <RoundEnd v={v} giver />;

  if (s.phase === 'ready') {
    const secs = Math.round(t.ms / 1000);
    return (
      <>
        <Bar v={v} left={<RoundTitle s={s} />} />
        <Scores s={s} me={v.me.team} />
        <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <Face koi={v.me.koi} size={210} className="fb-bob" />
          <h2 className="t fb-slap" style={{ fontSize: 44 }}>You’re up</h2>
          <p style={{ fontSize: 20, lineHeight: 1.35, maxWidth: 320 }}>{round.rule}</p>
          <p style={{ fontSize: 18, fontWeight: 900 }}>{t.ms < s.seconds * 1000 ? `You keep the ${secs} seconds you had left.` : `You have ${secs} seconds.`}</p>
        </div>
        <button className="fb-btn" style={{ minHeight: 92, fontSize: 30 }} disabled={!words} onClick={() => { haptics.buzzIn(); void v.act((x) => (x.turn?.no === t.no ? g.startTurn(x, serverNow()) : x)); }}>
          {words ? 'Start my turn' : 'Getting the words…'}
        </button>
      </>
    );
  }

  const lead = Math.ceil(((t.startsAt ?? 0) - now) / 1000);
  if (lead > 0) return <CountIn n={lead} text={round.rule} />;
  const left = Math.max(0, (t.deadline ?? 0) - now);
  const text = (t.word && words?.[t.word]) || '';
  const same = (x: g.State) => x.turn?.no === t.no && x.turn.word === t.word;
  const got = () => {
    haptics.buzzIn();
    sounds.got();
    void v.act((x) => (same(x) ? g.gotIt(x, text, serverNow()) : x));
  };

  if (left <= 0) {
    const end = (counted: string | null) => {
      if (counted) sounds.got();
      void v.act((x) => (same(x) ? g.endTurn(x, players, counted, serverNow()) : x));
    };
    return (
      <>
        <Bar v={v} left={<RoundTitle s={s} />} />
        <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 18, width: '100%' }}>
          <h2 className="t fb-slap" style={{ fontSize: 52 }}>Time’s up</h2>
          <p style={{ fontSize: 21 }}>Did they get this one before time ran out?</p>
          <WordCard text={text} small />
        </div>
        <button className="fb-btn" style={{ minHeight: 76, fontSize: 26 }} onClick={() => end(text)}>Yes, count it</button>
        <button className="fb-btn alt" onClick={() => end(null)}>No</button>
      </>
    );
  }
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div><RoundTitle s={s} /></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><FullScreen /><Clock ms={left} total={t.ms} size={84} /></div>
      </div>
      <WordCard key={t.word} text={text} />
      <p style={{ textAlign: 'center', fontSize: 19, fontWeight: 900 }}>{round.rule}</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, fontSize: 17 }}>
        <span>{t.got.length} this turn, {g.wordsLeft(s)} left</span>
        {t.got.length > 0 && <button className="fb-link" onClick={() => { haptics.tap(); void v.act((x) => (x.turn?.no === t.no && x.turn.got.length === t.got.length ? g.undo(x, serverNow()) : x)); }}>Undo last</button>}
      </div>
      <button className="fb-btn" style={{ minHeight: 104, fontSize: 34 }} disabled={!text} onClick={got}>Got it</button>
      <button className="fb-btn alt" disabled={!s.bowl.length} onClick={() => { haptics.tap(); sounds.skip(); void v.act((x) => (same(x) ? g.skip(x, serverNow()) : x)); }}>{s.bowl.length ? 'Skip' : 'Last word in the bowl'}</button>
    </>
  );
}

function CountIn({ n, text }: { n: number; text: string }) {
  return (
    <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
      <Ring size={320} seconds={9}><span key={n} className="t fb-slap" style={{ fontSize: 120, display: 'block', lineHeight: 1 }}>{n}</span></Ring>
      <p style={{ fontSize: 21, fontWeight: 900 }}>{text}</p>
    </div>
  );
}

/** Shrinks long words so they stay on the card. */
function WordCard({ text, small }: { text: string; small?: boolean }) {
  const longest = Math.max(1, ...text.split(/\s+/).map((w) => w.length));
  const size = Math.min(small ? 38 : 58, Math.floor(420 / longest), text.length > 24 ? 38 : 58);
  return (
    <div className="fb-card fb-slap" style={{ flex: small ? undefined : 1, minHeight: small ? 110 : 190, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
      <span data-testid="word" className="t" style={{ fontSize: Math.max(18, size), overflowWrap: 'anywhere' }}>{text || '…'}</span>
    </div>
  );
}

function Watcher({ v }: { v: View }) {
  const { s, players, me, isHost } = v;
  const t = s.turn!;
  const now = useNow(s.phase === 'turn');
  useTurnSounds(s, now, isHost);
  const mine = t.team === me.team;
  const popped = useCallback(() => {
    if (mine) haptics.win();
    if (isHost) sounds.got();
  }, [mine, isHost]);
  useRise(s.phase === 'turn' ? t.got.length : 0, popped);
  const giver = players[t.giver];
  const name = giver?.name ?? 'Someone';
  const round = g.ROUNDS[s.round - 1];
  if (s.phase === 'roundEnd') return <RoundEnd v={v} />;
  if (s.phase === 'ready') {
    return (
      <>
        <Bar v={v} left={<RoundTitle s={s} />} />
        <Scores s={s} me={me.team} />
        <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Face koi={giver?.koi} size={170} className="fb-bob" />
          <h2 className="t" style={{ fontSize: 34, overflowWrap: 'anywhere' }}>{name} is up</h2>
          <p style={{ fontSize: 19, lineHeight: 1.35 }}>{mine ? 'Get ready to guess.' : `${teamName(t.team)} are guessing.`} {round.rule}</p>
        </div>
        {s.last && <LastTurn s={s} />}
        {isHost && giver?.online === false && <button className="fb-btn alt" onClick={() => void v.act((x) => g.skipGiver(x, players, serverNow()))}>{name}’s phone is asleep. Pick someone else</button>}
      </>
    );
  }
  const lead = Math.ceil(((t.startsAt ?? 0) - now) / 1000);
  if (lead > 0) return <CountIn n={lead} text={mine ? `${name} ${round.now}. You guess.` : `${teamName(t.team)} are guessing.`} />;
  const left = Math.max(0, (t.deadline ?? 0) - now);
  const last = t.got[t.got.length - 1];
  return (
    <>
      <Bar v={v} left={<RoundTitle s={s} />} />
      <Scores s={s} me={me.team} />
      <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <h2 className="t" style={{ fontSize: 34 }}>{left <= 0 ? 'Time’s up' : mine ? 'Shout it out' : 'Listen for slips'}</h2>
        <div style={{ position: 'relative' }}>
          {last && <span key={last.id + t.got.length} className="fb-ripple" style={{ inset: 0, color: t.team ? '#17213d' : '#e63a24' }} />}
          <Ring size={300} round={s.round} seconds={left < 10_000 ? 12 : 30}><Clock ms={left} total={t.ms} size={104} /></Ring>
        </div>
        <div style={{ minHeight: 56 }}>{last && <span key={last.id + t.got.length} className="fb-card fb-slap t" style={{ display: 'inline-block', padding: '8px 18px', fontSize: 22, overflowWrap: 'anywhere' }}>{last.text}</span>}</div>
        <p style={{ fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}><Face koi={giver?.koi} size={44} />{name} {round.now}. {g.wordsLeft(s)} left.</p>
      </div>
    </>
  );
}

function LastTurn({ s }: { s: g.State }) {
  const l = s.last!;
  return (
    <div className="fb-card" style={{ padding: 14, fontSize: 17, lineHeight: 1.4 }}>
      <strong style={{ fontWeight: 900 }}>{l.got.length ? `${l.name} got ${l.got.length} for ${teamName(l.team)}` : `${l.name} got none that time`}</strong>
      {l.got.length > 0 && <div style={{ overflowWrap: 'anywhere' }}>{l.got.join(', ')}</div>}
    </div>
  );
}

function RoundEnd({ v, giver }: { v: View; giver?: boolean }) {
  const { s, players, isHost } = v;
  useEffect(() => sounds.round(), []);
  const [a, b] = s.byRound[s.round - 1] ?? [0, 0];
  const next = g.ROUNDS[s.round];
  const t = s.turn!;
  const name = giver ? 'You' : players[t.giver]?.name ?? 'Someone';
  return (
    <>
      <Bar v={v} left={<RoundTitle s={s} />} />
      <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <Ring size={250} round={s.round} seconds={14}><Face koi={players[t.giver]?.koi} size={112} /></Ring>
        <h2 className="t fb-slap" style={{ fontSize: 40 }}>The bowl is empty</h2>
        <p style={{ fontSize: 19, lineHeight: 1.4 }}>{name} got the last word. This round: {teamName(0)} {a}, {teamName(1)} {b}.</p>
        {next && <p style={{ fontSize: 19, lineHeight: 1.4 }}>All the words go back in. Next is <strong>{next.name}</strong>.</p>}
      </div>
      <Scores s={s} me={v.me.team} />
      {giver && t.got.length > 0 && <button className="fb-link" onClick={() => void v.act((x) => g.undo(x, serverNow()))}>Undo: they didn’t get “{t.got[t.got.length - 1].text}”</button>}
      {giver || isHost ? (
        <button className="fb-btn" onClick={() => void v.act((x) => (x.round === s.round ? g.nextRound(x, players, serverNow()) : x))}>{next ? `On to ${next.name}` : 'See who won'}</button>
      ) : <p className="fb-card fb-note">{players[t.giver]?.name ?? v.hostName} moves us on.</p>}
    </>
  );
}

function Over({ v }: { v: View }) {
  const { code, s, players, me, isHost } = v;
  const w = g.winner(s);
  const won = w === me.team;
  useEffect(() => {
    sounds.win();
    if (won) haptics.win();
  }, [won]);
  const heroes = useMemo(() => g.teamPlayers(players, w ?? me.team), [players, w, me.team]);
  return (
    <>
      <Bar v={v} left={<span style={{ fontSize: 17, fontWeight: 900 }}>Final score</span>} />
      <h1 className="t fb-slap" style={{ fontSize: 48, textAlign: 'center' }}>{w == null ? 'It’s a tie' : `${teamName(w)} win`}</h1>
      <div style={{ alignSelf: 'center', width: '100%', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
        {heroes.map((u, i) => (
          <div key={u} className="fb-swimin" style={{ textAlign: 'center', width: heroes.length > 4 ? 88 : 128, animationDelay: `${0.3 + i * 0.15}s`, fontSize: 16, fontWeight: 900, overflowWrap: 'anywhere' }}>
            <Face koi={players[u].koi} size={heroes.length > 4 ? 88 : 128} className="fb-bob" />
            {players[u].name}
          </div>
        ))}
      </div>
      <div className="fb-card" style={{ marginTop: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 18, textAlign: 'right' }}>
          <thead><tr><th style={{ textAlign: 'left' }}>Round</th><th>{teamName(0)}</th><th>{teamName(1)}</th></tr></thead>
          <tbody>
            {s.byRound.map(([a, b], i) => <tr key={i}><td style={{ textAlign: 'left', padding: '7px 0' }}>{g.ROUNDS[i].name}</td><td>{a}</td><td>{b}</td></tr>)}
            <tr className="t" style={{ fontSize: 26, borderTop: '3px solid var(--ink)' }}><td style={{ textAlign: 'left', padding: '8px 0 0' }}>Total</td><td style={{ paddingTop: 8 }}>{s.scores[0]}</td><td style={{ paddingTop: 8 }}>{s.scores[1]}</td></tr>
          </tbody>
        </table>
      </div>
      {isHost ? <button className="fb-btn" onClick={() => void net.newGame(code, s, players)}>Play again</button> : <p className="fb-card fb-note">Stay here to play again. {v.hostName} starts the next one.</p>}
    </>
  );
}

function Menu({ v, onClose, onLeave }: { v: View; onClose: () => void; onLeave: () => void }) {
  const { s, players, isHost, uid } = v;
  const [quiet, setQuiet] = useState(isMuted);
  const [sure, setSure] = useState<'leave' | 'end' | null>(null);
  const playing = s.phase === 'ready' || s.phase === 'turn' || s.phase === 'roundEnd';
  const giver = s.turn ? players[s.turn.giver]?.name ?? 'the clue giver' : '';
  return (
    <Sheet title={`Room ${v.code}`} onClose={onClose}>
      <button className="fb-btn alt small" onClick={() => { setMuted(!quiet); setQuiet(!quiet); }}>{quiet ? 'Turn sound on' : 'Turn sound off'}</button>
      {isHost && playing && (
        <>
          {s.phase !== 'roundEnd' && <button className="fb-btn alt small" onClick={() => { void v.act((x) => g.skipGiver(x, players, serverNow())); onClose(); }}>Pick someone else instead of {giver}</button>}
          {([0, 1] as const).map((t) => (
            <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 18, fontWeight: 900 }}>{teamName(t)}: {s.scores[t]}</span>
              <button className="fb-step" aria-label={`Take a point from ${teamName(t)}`} onClick={() => void v.act((x) => g.adjust(x, t, -1))}>−</button>
              <button className="fb-step" aria-label={`Give ${teamName(t)} a point`} onClick={() => void v.act((x) => g.adjust(x, t, 1))}>+</button>
            </div>
          ))}
        </>
      )}
      {isHost && s.phase !== 'lobby' && (
        <button className="fb-btn alt small" onClick={() => (sure === 'end' ? (void net.newGame(v.code, s, players), onClose()) : setSure('end'))}>{sure === 'end' ? 'Yes, end it and clear the words' : 'End game, back to the lobby'}</button>
      )}
      <button className="fb-btn small" onClick={() => (sure === 'leave' ? onLeave() : setSure('leave'))}>{sure === 'leave' ? 'Yes, leave' : 'Leave game'}</button>
      <p style={{ fontSize: 15, lineHeight: 1.4 }}>Playing as {players[uid]?.name}. Got a TV or laptop? Open {location.host}/fishbowl/tv on it to show the score and timer.</p>
    </Sheet>
  );
}
