import { useEffect, useMemo, useState } from 'react';
import { onValue, ref, set } from 'firebase/database';
import { MECHANIC_LABEL, packsIn, validateQuestion } from '../lib/bank';
import { db, ensureUser } from '../lib/firebase';
import type { Mechanic, Question, QuestionBank } from '../lib/types';

type Verdict = 'keep' | 'cut' | 'fix';
type StatusFilter = 'all' | 'todo' | Verdict;

const MECHANICS: Mechanic[] = ['closest', 'ranked', 'speed', 'survey', 'climb', 'final'];
const VERDICT_COLOR: Record<Verdict, string> = { keep: 'var(--mint)', cut: 'var(--red)', fix: 'var(--gold)' };
const DIFF = ['', 'Easy', 'Medium', 'Hard'];

/**
 * Question review: read every question with its answer and source, and mark it keep, cut or
 * fix. "Cut" questions are left out of games straight away. Decisions are shared, so two
 * people can review on two devices.
 */
export default function ReviewApp() {
  const [bank, setBank] = useState<Question[] | null>(null);
  const [error, setError] = useState('');
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [mech, setMech] = useState<Mechanic | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('todo');
  const [category, setCategory] = useState('all');
  const [pack, setPack] = useState('all');

  useEffect(() => {
    document.title = 'Operation Play · Question review';
    let subs: (() => void)[] = [];
    (async () => {
      try {
        const load = async (url: string) => {
          const res = await fetch(url, { cache: 'no-cache' });
          if (!res.ok) throw new Error(`Could not load questions (${res.status})`);
          return ((await res.json()) as QuestionBank).questions;
        };
        setBank((await Promise.all([load('/questions.json'), load('/climb.json')])).flat());
        await ensureUser();
        subs = [
          onValue(ref(db, 'review'), (s) => setVerdicts(s.val() ?? {})),
          onValue(ref(db, 'reviewNotes'), (s) => setNotes(s.val() ?? {})),
        ];
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => subs.forEach((u) => u());
  }, []);

  const categories = useMemo(() => Array.from(new Set((bank ?? []).filter((q) => mech === 'all' || q.mechanic === mech).map((q) => q.category))).sort(), [bank, mech]);

  const shown = useMemo(
    () =>
      (bank ?? []).filter(
        (q) =>
          (mech === 'all' || q.mechanic === mech) &&
          (category === 'all' || q.category === category) &&
          (pack === 'all' || String(q.pack ?? 'none') === pack) &&
          (status === 'all' || (status === 'todo' ? !verdicts[q.id] : verdicts[q.id] === status)),
      ),
    [bank, mech, category, pack, status, verdicts],
  );

  if (error) return <Page><p style={{ color: 'var(--red)' }}>{error}</p></Page>;
  if (!bank) return <Page><p style={{ color: 'var(--muted)' }}>Loading questions…</p></Page>;

  const count = (m: Mechanic) => bank.filter((q) => q.mechanic === m);
  const done = bank.filter((q) => verdicts[q.id]).length;

  return (
    <Page>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="eyebrow">Operation Play</span>
        <h1 className="display" style={{ margin: 0, fontSize: 36 }}>Question review</h1>
        <p style={{ margin: 0, color: 'var(--muted)', lineHeight: 1.5 }}>
          {done} of {bank.length} reviewed. <b style={{ color: 'var(--red)' }}>Cut</b> takes a question out of the game right away.{' '}
          <b style={{ color: 'var(--gold)' }}>Fix</b> flags it for a rewrite; add a note saying what's wrong.
        </p>
        <div style={{ height: 6, background: 'var(--panel-2)', borderRadius: 3, marginTop: 4 }}>
          <div style={{ width: `${(done / Math.max(1, bank.length)) * 100}%`, height: '100%', background: 'var(--gold)', borderRadius: 3 }} />
        </div>
      </header>

      <table style={{ borderCollapse: 'collapse', fontSize: 14, width: '100%' }}>
        <thead>
          <tr style={{ color: 'var(--muted)', textAlign: 'right' }}>
            <th style={{ textAlign: 'left', fontWeight: 600, padding: '4px 0' }}>Round</th>
            <th style={{ fontWeight: 600 }}>Total</th>
            <th style={{ fontWeight: 600 }}>Keep</th>
            <th style={{ fontWeight: 600 }}>Fix</th>
            <th style={{ fontWeight: 600 }}>Cut</th>
            <th style={{ fontWeight: 600 }}>To do</th>
          </tr>
        </thead>
        <tbody className="num">
          {MECHANICS.map((m) => {
            const qs = count(m);
            const n = (v: Verdict) => qs.filter((q) => verdicts[q.id] === v).length;
            return (
              <tr key={m} style={{ textAlign: 'right', borderTop: '1px solid var(--line-soft)' }}>
                <td style={{ textAlign: 'left', padding: '6px 0' }}>{MECHANIC_LABEL[m]}</td>
                <td>{qs.length}</td>
                <td style={{ color: 'var(--mint)' }}>{n('keep')}</td>
                <td style={{ color: 'var(--gold)' }}>{n('fix')}</td>
                <td style={{ color: 'var(--red)' }}>{n('cut')}</td>
                <td>{qs.length - n('keep') - n('fix') - n('cut')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, position: 'sticky', top: 0, background: 'var(--bg)', padding: '10px 0', zIndex: 2 }}>
        <Select label="Pack" value={pack} onChange={setPack} options={[['all', 'All packs'], ...packsIn(bank).map((n) => [String(n), `Pack ${n}`] as [string, string]), ['none', 'Not in a pack']]} />
        <Select label="Round" value={mech} onChange={(v) => { setMech(v as Mechanic | 'all'); setCategory('all'); }} options={[['all', 'All rounds'], ...MECHANICS.map((m) => [m, MECHANIC_LABEL[m]] as [string, string])]} />
        <Select label="Category" value={category} onChange={setCategory} options={[['all', 'All categories'], ...categories.map((c) => [c, c] as [string, string])]} />
        <Select label="Status" value={status} onChange={(v) => setStatus(v as StatusFilter)} options={[['todo', 'Not reviewed'], ['all', 'Everything'], ['keep', 'Kept'], ['fix', 'Needs a fix'], ['cut', 'Cut']]} />
        <span style={{ alignSelf: 'center', color: 'var(--muted)', fontSize: 14 }}>{shown.length} shown</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {shown.map((q) => (
          <Card key={q.id} q={q} verdict={verdicts[q.id]} note={notes[q.id] ?? ''} />
        ))}
        {shown.length === 0 && <p style={{ color: 'var(--muted)', textAlign: 'center', padding: 40 }}>Nothing here. {status === 'todo' ? 'All reviewed!' : ''}</p>}
      </div>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <main style={{ maxWidth: 760, margin: '0 auto', padding: '28px 18px 80px', display: 'flex', flexDirection: 'column', gap: 18 }}>{children}</main>;
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field" style={{ height: 44, fontSize: 15, padding: '0 10px', width: 'auto', minWidth: 150 }}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Card({ q, verdict, note }: { q: Question; verdict?: Verdict; note: string }) {
  const [draft, setDraft] = useState(note);
  useEffect(() => setDraft(note), [note]);
  const errs = validateQuestion(q);
  const mark = (v: Verdict) => void set(ref(db, `review/${q.id}`), verdict === v ? null : v);
  const saveNote = () => {
    if (draft.trim() !== note) void set(ref(db, `reviewNotes/${q.id}`), draft.trim() || null);
  };

  return (
    <article style={{ background: 'var(--panel)', borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, borderLeft: `5px solid ${verdict ? VERDICT_COLOR[verdict] : 'var(--line)'}` }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--muted)' }}>
        <span style={{ fontWeight: 700, color: 'var(--text)' }}>{MECHANIC_LABEL[q.mechanic]}</span>
        <span>· {q.pack ? `Pack ${q.pack}` : 'Not in a pack'}</span>
        <span>· {q.category}</span>
        <span>· {DIFF[q.difficulty]}</span>
        <span style={{ marginLeft: 'auto', fontFamily: 'monospace' }}>{q.id}</span>
      </div>
      <p style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.35 }}>{q.prompt}</p>
      <AnswerBlock q={q} />
      {q.fact && <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>Fact on screen: {q.fact}</p>}
      <div style={{ fontSize: 13, color: 'var(--faint)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {q.source ? (
          <span>
            Source:{' '}
            {q.source.split(/(https?:\/\/[^\s,;)]+)/).map((part, i) =>
              i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer" style={{ color: 'var(--ice)' }}>{part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}</a> : part,
            )}
          </span>
        ) : (
          <span style={{ color: 'var(--gold)' }}>No source</span>
        )}
        {q.verified === 'estimate' && <span style={{ color: 'var(--gold)' }}>Survey shares are estimates</span>}
      </div>
      {errs.length > 0 && <p style={{ margin: 0, color: 'var(--red)', fontSize: 14 }}>Won't load in the game: {errs.join('; ')}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        {(['keep', 'fix', 'cut'] as Verdict[]).map((v) => (
          <button
            key={v}
            className="btn"
            onClick={() => mark(v)}
            aria-pressed={verdict === v}
            style={{ flex: 1, minHeight: 46, textTransform: 'capitalize', borderColor: VERDICT_COLOR[v], color: verdict === v ? 'var(--bg)' : VERDICT_COLOR[v], background: verdict === v ? VERDICT_COLOR[v] : 'transparent' }}
          >
            {v}
          </button>
        ))}
      </div>
      {(verdict === 'fix' || note) && (
        <input
          className="field"
          aria-label={`Note for ${q.id}`}
          placeholder="What needs fixing?"
          value={draft}
          maxLength={300}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={saveNote}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          style={{ height: 46, fontSize: 15 }}
        />
      )}
    </article>
  );
}

function AnswerBlock({ q }: { q: Question }) {
  const box = { background: 'var(--panel-2)', borderRadius: 12, padding: '10px 14px', fontSize: 15, lineHeight: 1.5 } as const;
  switch (q.mechanic) {
    case 'closest':
      return (
        <div style={box}>
          Answer: <b style={{ color: 'var(--gold)' }}>{q.format === 'year' ? q.answer : q.answer.toLocaleString('en-US')}</b>
          {q.unit ? ` ${q.unit}` : ''}
        </div>
      );
    case 'speed':
      return (
        <div style={box}>
          Answer: <b style={{ color: 'var(--gold)' }}>{q.answer}</b>
          <div style={{ color: 'var(--muted)' }}>Wrong choices: {q.choices.join(' · ')}</div>
        </div>
      );
    case 'final':
      return (
        <div style={box}>
          Answer: <b style={{ color: 'var(--gold)' }}>{q.answer}</b>
          {q.accept?.length ? <div style={{ color: 'var(--muted)' }}>Also accepted: {q.accept.join(' · ')}</div> : null}
        </div>
      );
    case 'ranked':
      return (
        <ol style={{ ...box, margin: 0, paddingLeft: 36 }}>
          <div style={{ marginLeft: -22, color: 'var(--muted)', fontSize: 13 }}>Correct order ({q.orderLabel})</div>
          {q.items.map((it) => (
            <li key={it.label}>
              <b>{it.label}</b>
              {it.detail ? <span style={{ color: 'var(--muted)' }}> · {it.detail}</span> : null}
            </li>
          ))}
        </ol>
      );
    case 'survey':
      return (
        <div style={{ ...box, display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 16px' }}>
          {q.answers.map((a) => (
            <div key={a.text} style={{ display: 'contents' }}>
              <span>
                <b>{a.text}</b>
                {a.accept?.length ? <span style={{ color: 'var(--muted)', fontSize: 13 }}> (also: {a.accept.join(', ')})</span> : null}
              </span>
              <span className="num" style={{ color: 'var(--gold)', textAlign: 'right' }}>{a.points}</span>
            </div>
          ))}
        </div>
      );
  }
}
