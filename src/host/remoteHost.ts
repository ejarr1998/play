import { useCallback, useEffect, useRef, useState } from 'react';
import { get, onChildAdded, onValue, ref, remove, set, update } from 'firebase/database';
import { db, serverNow } from '../lib/firebase';
import { sfx } from '../lib/sfx';
import { TEAM_IDS, type TeamId } from '../lib/types';
import { advance, nextLabel } from './actions';
import type { HostEngine } from './engine';

/**
 * The phone remote, TV side.
 *
 * Pairing: the TV keeps a secret key in `remoteKey` (only the TV can read it) and shows it in a
 * QR link. A phone that opens the link writes the key under `remotes/<its uid>`; the database
 * rules accept that write only if the key matches. The moment a new phone pairs, the TV changes
 * the key (and rewrites it for every paired phone), so a link works once: anyone else who scans
 * the same QR is refused.
 *
 * Commands: a paired phone pushes `{cmd, arg}` to `remoteCmds`; the rules check the phone is
 * paired and stamp the server time. The TV runs each command through the same code as its own
 * keys, then deletes it. What the remote should show (the Next label, mute, locked teams) is
 * published to `remoteView`.
 */

/** As stored: the database drops empty lists and nulls, so every field may be missing. */
export interface RemoteView {
  next?: string | null;
  muted?: boolean;
  audioOn?: boolean;
  locked?: TeamId[];
  marks?: Partial<Record<TeamId, boolean>> | null;
  undo?: boolean;
}

export type RemoteCmd = 'next' | 'mute' | 'unmute' | 'right' | 'wrong' | 'mark' | 'end' | 'teams' | 'shuffle' | 'credit' | 'undo';

const newKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export function remoteUrl(code: string, key: string) {
  return `${location.origin}/remote?code=${code}#k=${key}`;
}

export function useRemoteHost(engine: HostEngine) {
  const code = engine.code;
  const r = useCallback((p: string) => ref(db, `rooms/${code}/${p}`), [code]);
  const key = useRef<string | null>(null);
  const known = useRef<Set<string> | null>(null);
  const [remotes, setRemotes] = useState<string[]>([]);
  const [justPaired, setJustPaired] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  /** A fresh key; every phone already paired keeps working. */
  const rotate = useCallback(
    async (keep: string[]) => {
      const k = newKey();
      key.current = k;
      const paths: Record<string, unknown> = { remoteKey: k };
      for (const uid of keep) paths[`remotes/${uid}`] = k;
      await update(ref(db, `rooms/${code}`), paths);
      return k;
    },
    [code],
  );

  // Load (or make) the key, then watch for phones pairing.
  useEffect(() => {
    let live = true;
    let stop = () => {};
    (async () => {
      const k = (await get(r('remoteKey'))).val() as string | null;
      if (!live) return;
      key.current = k ?? (await rotate([]));
      stop = onValue(r('remotes'), (s) => {
        const all = Object.keys((s.val() as Record<string, string> | null) ?? {});
        setRemotes(all);
        if (!known.current) {
          known.current = new Set(all);
          return;
        }
        const fresh = all.filter((u) => !known.current!.has(u));
        known.current = new Set(all);
        if (fresh.length) {
          // The link has been used: retire it so nobody else can pair with the same QR.
          setJustPaired(fresh[fresh.length - 1]!);
          setLink(null);
          void rotate(all);
        }
      });
    })();
    return () => {
      live = false;
      stop();
    };
  }, [r, rotate]);

  // Run commands from paired phones.
  useEffect(() => {
    return onChildAdded(r('remoteCmds'), (snap) => {
      const c = snap.val() as { cmd: RemoteCmd; arg?: string; at: number } | null;
      void remove(snap.ref);
      if (!c || serverNow() - c.at > 15_000) return; // stale (the TV was away)
      const s = engine.state;
      switch (c.cmd) {
        case 'next':
          if (nextLabel(engine)) advance(engine);
          break;
        case 'mute':
        case 'unmute':
          sfx.setMuted(c.cmd === 'mute');
          break;
        case 'right':
        case 'wrong':
          if (s.phase === 'question' && s.judging) void engine.judge(c.cmd === 'right');
          break;
        case 'mark':
          if (s.phase === 'finalReveal' && TEAM_IDS.includes(c.arg as TeamId)) void engine.toggleFinalMark(c.arg as TeamId);
          break;
        case 'credit': {
          // arg: team index, guess index, board slot, one digit each
          const m = /^([0-3])([0-2])([0-9])$/.exec(c.arg ?? '');
          if (m) void engine.creditSurvey(TEAM_IDS[Number(m[1])]!, Number(m[2]), Number(m[3]));
          break;
        }
        case 'undo':
          void engine.reopenQuestion();
          break;
        case 'end':
          if (s.phase !== 'lobby') void engine.playAgain();
          break;
        case 'teams':
          if (s.phase === 'lobby' && ['2', '3', '4'].includes(c.arg ?? '')) void engine.setTeamCount(Number(c.arg));
          break;
        case 'shuffle':
          if (s.phase === 'lobby') void engine.shuffleTeams();
          break;
      }
    });
  }, [engine, r]);

  // Tell the remote what the TV is showing.
  useEffect(() => {
    let last = '';
    const publish = () => {
      const s = engine.state;
      const ids = engine.activeTeamIds();
      const view: RemoteView = {
        next: nextLabel(engine),
        muted: sfx.muted,
        audioOn: sfx.ready,
        locked: s.phase === 'question' || s.phase === 'final' ? ids.filter((t) => engine.answers[t]?.locked) : [],
        marks: s.phase === 'finalReveal' ? Object.fromEntries(ids.map((t) => [t, engine.finalMark(t)])) : null,
        undo: engine.canUndo(),
      };
      const json = JSON.stringify(view);
      if (json === last) return;
      last = json;
      void set(r('remoteView'), view).catch(() => {});
    };
    publish();
    const a = engine.subscribe(publish);
    const b = sfx.subscribe(publish);
    const h = setInterval(publish, 2000); // so the undo offer expires on the phone too
    return () => {
      a();
      b();
      clearInterval(h);
    };
  }, [engine, r]);

  /** A fresh one-time link for the QR. */
  const openPairing = useCallback(async () => {
    setJustPaired(null);
    const k = await rotate(known.current ? [...known.current] : []);
    const url = remoteUrl(code, k);
    setLink(url);
    return url;
  }, [code, rotate]);

  const closePairing = useCallback(() => setLink(null), []);

  const disconnectAll = useCallback(async () => {
    known.current = new Set();
    await set(r('remotes'), null);
    await rotate([]);
  }, [r, rotate]);

  return { remotes, justPaired, link, openPairing, closePairing, disconnectAll };
}
