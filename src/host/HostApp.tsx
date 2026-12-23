import { useCallback, useEffect, useReducer, useState } from 'react';
import { get, ref } from 'firebase/database';
import { loadBank, packsIn } from '../lib/bank';
import { db, ensureUser } from '../lib/firebase';
import { sfx } from '../lib/sfx';
import type { Question } from '../lib/types';
import { HostEngine } from './engine';
import { Stage } from './Stage';
import { TvScene, type TvCentre } from './TvScene';
import { SCENE_OF } from '../lib/scenery';
import { standings } from '../lib/room';
import { HostControls } from './HostControls';
import { Lobby } from './screens/Lobby';
import { Intro } from './screens/Intro';
import { QuestionScreen } from './screens/QuestionScreen';
import { RevealScreen } from './screens/RevealScreen';
import { Standings } from './screens/Standings';
import { Wager } from './screens/Wager';
import { FinalQuestion, FinalReveal } from './screens/Final';
import { ClimbScreen } from './screens/Climb';
import { GameOver } from './screens/GameOver';

const HOST_ROOM = 'play:hostRoom';
const PRACTICE_ROOM = 'play:practiceRoom';
const PLAYTEST_ROOM = 'play:climbRoom';

/** Questions marked "cut" on the review page are left out of the game. */
async function loadPlayablePool(practice: boolean): Promise<Question[]> {
  if (practice) return (await Promise.all([loadBank('/practice.json'), ensureUser()]))[0];
  const [main, climb] = await Promise.all([loadBank(), loadBank('/climb.json'), ensureUser()]);
  const bank = [...main, ...climb];
  try {
    const review = (await get(ref(db, 'review'))).val() as Record<string, string> | null;
    if (review) return bank.filter((q) => review[q.id] !== 'cut');
  } catch {
    /* review data is optional */
  }
  return bank;
}

/** `/host?final=wager` still ends the real game with the Final Wager. */
const finaleOf = (real: boolean) => (real && new URLSearchParams(location.search).get('final') === 'wager' ? 'wager' : 'climb');

/**
 * Every game plays one pack of questions, picked in the lobby.
 * `practice` (the /practice page) is the same game with its own packs.
 * `playtest` (the /climb page) goes straight to Push Your Luck. Both put robots on empty teams.
 */
export default function HostApp({ practice = false, playtest = false }: { practice?: boolean; playtest?: boolean }) {
  const roomKey = practice ? PRACTICE_ROOM : playtest ? PLAYTEST_ROOM : HOST_ROOM;
  const [engine, setEngine] = useState<HostEngine | null>(null);
  const [pool, setPool] = useState<Question[] | null>(null);
  const [error, setError] = useState('');
  const [resuming, setResuming] = useState(true);
  const [, rerender] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    document.title = practice ? 'Operation Play · Practice' : 'Operation Play · TV';
    let live = true;
    (async () => {
      try {
        const p = await loadPlayablePool(practice);
        if (!live) return;
        setPool(p);
        const code = localStorage.getItem(roomKey);
        if (code) {
          const e = await HostEngine.resume(code, p, { practice, playtest, finale: finaleOf(!practice && !playtest) });
          if (e && live && e.state.phase !== 'over') setEngine(e);
          else e?.dispose();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (live) setResuming(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [practice, playtest, roomKey]);

  useEffect(() => {
    if (!engine) return;
    const off = engine.subscribe(rerender);
    // Lets the end-to-end test read the game from the dev server. Not in production builds.
    if (import.meta.env.DEV) (window as unknown as { __engine?: HostEngine }).__engine = engine;
    return () => {
      off();
    };
  }, [engine]);

  useEffect(() => () => engine?.dispose(), [engine]);

  useEffect(() => sfx.autoUnlock(), []);
  const unlockAudio = useCallback(() => sfx.unlock(), []);

  const newGame = useCallback(async () => {
    if (!pool) return;
    unlockAudio();
    try {
      engine?.dispose();
      const e = await HostEngine.create(pool, { practice, playtest, finale: finaleOf(!practice && !playtest) });
      const old = engine?.code ?? localStorage.getItem(roomKey);
      localStorage.setItem(roomKey, e.code);
      if (old) await e.bringFrom(old).catch(() => {}); // expired or not ours any more
      setEngine(e);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [pool, engine, unlockAudio, practice, playtest, roomKey]);

  if (!engine) {
    return (
      <Stage>
        <Splash practice={practice} playtest={playtest} ready={!!pool && !resuming} error={error} onStart={newGame} count={practice ? packsIn(pool ?? []).length : (pool?.length ?? 0)} />
      </Stage>
    );
  }

  const s = engine.state;
  let screen;
  switch (s.phase) {
    case 'lobby':
      screen = <Lobby engine={engine} />;
      break;
    case 'intro':
      screen = <Intro engine={engine} />;
      break;
    case 'question':
      screen = s.climb ? <ClimbScreen engine={engine} /> : <QuestionScreen engine={engine} />;
      break;
    case 'reveal':
      screen = <RevealScreen engine={engine} />;
      break;
    case 'standings':
      screen = <Standings engine={engine} />;
      break;
    case 'wager':
      screen = <Wager engine={engine} />;
      break;
    case 'final':
      screen = <FinalQuestion engine={engine} />;
      break;
    case 'finalReveal':
      screen = <FinalReveal engine={engine} />;
      break;
    case 'climbIntro':
    case 'climbHow':
    case 'climbReady':
    case 'climbChoices':
    case 'climbReveal':
    case 'tieReveal':
      screen = <ClimbScreen engine={engine} />;
      break;
    case 'over':
      screen = <GameOver engine={engine} onNewGame={newGame} />;
      break;
  }

  // In-game, every screen sits on the night village, dimmed so text reads. The standings and the
  // winner's screen turn the sky to the leading team's colors.
  // Each round has its own place: Closest in the village, Ranked at the cabin, Speed on the
  // train, Survey on the frozen lake. The sky is a plain night that belongs to no team, except
  // in the standings and on the winner's screen, where it takes the leader's colors.
  const leader = standings(engine.teams)[0]?.team;
  const sky = (s.phase === 'standings' || s.phase === 'over') && leader ? SCENE_OF[leader] : 'night';
  const mech = s.question?.mechanic ?? s.plan[s.round - 1]?.mechanic;
  const centre: TvCentre = s.phase === 'over' ? 'village' : mech === 'ranked' ? 'cabin' : mech === 'speed' ? 'train' : mech === 'survey' ? 'lake' : 'village';
  return (
    <Stage>
      {s.phase !== 'lobby' && (
        <>
          <TvScene palette={sky} moon={false} centre={engine.climb.active() ? 'village' : centre} treeX={engine.climb.active() ? 985 : undefined} />
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 40%, rgba(4,8,14,.5), rgba(4,8,14,.78))' }} />
        </>
      )}
      <div key={s.phase + (s.question?.key ?? '')} className={s.phase !== 'lobby' ? 'tv-frost' : undefined} style={{ position: 'absolute', inset: 0 }}>
        {screen}
      </div>
      {practice && s.phase !== 'lobby' && (
        <span className="tag" style={{ position: 'absolute', left: engine.climb.active() ? 780 : '50%', top: 12, transform: 'translateX(-50%)', zIndex: 80, background: 'var(--mint)' }}>Practice</span>
      )}
      <HostControls engine={engine} onUnlock={unlockAudio} />
    </Stage>
  );
}

function Splash({ practice, playtest, ready, error, onStart, count }: { practice: boolean; playtest: boolean; ready: boolean; error: string; onStart: () => void; count: number }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
      <span className="eyebrow" style={practice ? { color: 'var(--mint)' } : undefined}>
        {practice ? 'Practice game · none of these questions are in the real one' : playtest ? 'Playtest · the final round only' : 'Christmas Trivia · 2026'}
      </span>
      <h1 className="display" style={{ margin: 0, fontSize: 120, lineHeight: 1, color: 'var(--gold)' }}>
        {playtest ? 'Push Your Luck' : 'Operation Play'}
      </h1>
      {error ? (
        <p style={{ color: 'var(--red)', fontSize: 20, maxWidth: 760, textAlign: 'center' }}>{error}</p>
      ) : (
        <p style={{ color: 'var(--muted)', fontSize: 20, margin: 0 }}>{ready ? (practice ? `${count} packs, one whole game each` : `${count} questions loaded`) : 'Loading…'}</p>
      )}
      <button className="btn btn-primary" style={{ height: 64, fontSize: 20, padding: '0 36px' }} disabled={!ready} onClick={onStart} autoFocus>
        {practice ? 'Open the practice lobby' : 'Open the lobby'}
      </button>
      <a href={practice ? '/host' : '/practice'} style={{ color: 'var(--muted)', fontSize: 16 }}>
        {practice ? 'Go to the real game' : 'Play a practice game first'}
      </a>
      <p style={{ color: 'var(--faint)', fontSize: 15, margin: 0 }}>Put this screen on the TV. Sound comes from here.</p>
    </div>
  );
}
