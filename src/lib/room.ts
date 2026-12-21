import { useEffect, useMemo, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { db, serverNow } from './firebase';
import { TEAM_IDS, type Buzz, type GameState, type Player, type PublicQuestion, type Team, type TeamId } from './types';

export interface RoomData {
  state: GameState | null;
  teams: Partial<Record<TeamId, Team>>;
  players: Record<string, Player>;
  loaded: boolean;
}

/** Live room data shared by every screen. */
export function useRoom(code: string | null): RoomData {
  const [data, setData] = useState<RoomData>({ state: null, teams: {}, players: {}, loaded: false });
  useEffect(() => {
    if (!code) return;
    const got = { state: false, teams: false, players: false };
    const r = (p: string) => ref(db, `rooms/${code}/${p}`);
    const subs = [
      onValue(r('state'), (s) => {
        got.state = true;
        setData((d) => ({ ...d, state: s.val(), loaded: got.state && got.teams }));
      }),
      onValue(r('teams'), (s) => {
        got.teams = true;
        setData((d) => ({ ...d, teams: s.val() ?? {}, loaded: got.state && got.teams }));
      }),
      onValue(r('players'), (s) => {
        got.players = true;
        setData((d) => ({ ...d, players: s.val() ?? {} }));
      }),
    ];
    return () => subs.forEach((u) => u());
  }, [code]);
  return data;
}

/** Subscribes to any path under the room, returning its value (or null). */
export function useRoomValue<T>(code: string | null, path: string | null): T | null {
  const [v, setV] = useState<{ path: string | null; val: T | null }>({ path: null, val: null });
  useEffect(() => {
    if (!code || !path) return;
    return onValue(
      ref(db, `rooms/${code}/${path}`),
      (s) => setV({ path, val: s.val() }),
      () => setV({ path, val: null }), // permission denied: treat as empty
    );
  }, [code, path]);
  return v.path === path ? v.val : null;
}

export function activeTeams(teams: Partial<Record<TeamId, Team>>): TeamId[] {
  return TEAM_IDS.filter((t) => teams[t]);
}

export function teamOf(teams: Partial<Record<TeamId, Team>>, uid: string | null): TeamId | null {
  if (!uid) return null;
  return activeTeams(teams).find((t) => teams[t]?.members?.[uid]) ?? null;
}

export function members(team: Team | undefined, players: Record<string, Player>) {
  return Object.keys(team?.members ?? {})
    .filter((u) => players[u])
    .map((uid) => ({ uid, ...players[uid], captain: team?.captain === uid }))
    .sort((a, b) => Number(b.captain) - Number(a.captain) || a.joinedAt - b.joinedAt);
}

/** Teams sorted by score, highest first, with their rank (ties share). */
export function standings(teams: Partial<Record<TeamId, Team>>, scores?: Partial<Record<TeamId, number>>) {
  const ids = activeTeams(teams);
  const score = (t: TeamId) => scores?.[t] ?? teams[t]?.score ?? 0;
  const sorted = ids.slice().sort((a, b) => score(b) - score(a));
  return sorted.map((t) => ({ team: t, score: score(t), rank: 1 + sorted.filter((o) => score(o) > score(t)).length }));
}

/** Speed round: how many words are visible right now. */
export function typedWords(state: GameState | null, now = serverNow()) {
  const q = state?.question;
  const ty = state?.typing;
  if (!q?.words || !ty) return q?.words ?? 0;
  const elapsed = ty.elapsed + (ty.since == null ? 0 : Math.max(0, now - ty.since));
  return Math.min(q.words, Math.floor(elapsed / (q.msPerWord ?? 320)) + (elapsed > 0 ? 1 : 0));
}

export function typedMs(state: GameState | null, now = serverNow()) {
  const ty = state?.typing;
  if (!ty) return 0;
  return ty.elapsed + (ty.since == null ? 0 : Math.max(0, now - ty.since));
}

export function totalTypingMs(q: PublicQuestion | null | undefined) {
  return (q?.words ?? 0) * (q?.msPerWord ?? 320);
}

export function useBuzzes(code: string | null, qKey: string | null) {
  return useRoomValue<Partial<Record<TeamId, Buzz>>>(code, qKey ? `buzzes/${qKey}` : null) ?? {};
}

/** Seconds left on the current deadline, ticking. */
export function useCountdown(deadline: number | null | undefined) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!deadline) return;
    const i = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(i);
  }, [deadline]);
  return useMemo(() => (deadline ? Math.max(0, deadline - now) : 0), [deadline, now]);
}
