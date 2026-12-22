// Practice game: one phone against robots, start to finish, against the emulators. A second person
// joins halfway and must take over a robot's team. Same setup as game.cjs.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../public', f), 'utf8')).questions;
const practice = new Map(load('practice.json').map((q) => [q.prompt, q]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(14, 23), ...a);
const check = (ok, what) => {
  if (!ok) throw new Error('FAILED: ' + what);
  log('ok:', what);
};
const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`${who} console: ${m.text()}`));
};

(async () => {
  const browser = await chromium.launch();
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  watch(tv, 'TV');
  const shot = (page, name) => page.screenshot({ path: `${OUT}/practice-${name}.png` });
  const join = async (name, code) => {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
    watch(p, name);
    await p.goto(`${BASE}/?code=${code}`);
    await p.fill('#name', name);
    await p.getByRole('button', { name: /join/i }).click();
    return p;
  };
  const st = () =>
    tv.evaluate(() => {
      const e = window.__engine;
      return JSON.parse(JSON.stringify({ s: e.state, teams: e.teams, players: e.players, answers: e.answers, wagers: e.wagers }));
    });

  await tv.goto(BASE + '/practice');
  // A real game was played on this laptop before: practice must leave that record alone.
  const realHistory = JSON.stringify({ games: 3, seen: { 'cl-everest': 3 } });
  await tv.evaluate((h) => localStorage.setItem('play:history', h), realHistory);
  await tv.waitForSelector('text=44 practice questions loaded');
  await shot(tv, 'splash');
  await tv.getByRole('button', { name: 'Open the practice lobby' }).click();
  await tv.waitForFunction(() => window.__engine);
  const code = await tv.evaluate(() => window.__engine.code);
  check(await tv.getByRole('button', { name: 'Join on your phone first' }).isDisabled(), 'needs one person to start');
  const ana = await join('Ana', code);
  await sleep(1000);
  await tv.evaluate(() => window.__engine.setTeamCount(3));
  const target = { closest: 2, ranked: 1, speed: 4, survey: 1 };
  const plan = (await st()).s.plan;
  for (let i = 0; i < plan.length; i++) await tv.evaluate(([i, n]) => window.__engine.setRoundCount(i, n), [i, target[plan[i].mechanic]]);
  await sleep(500);
  await shot(tv, 'lobby');
  await tv.getByRole('button', { name: 'Start game', exact: true }).click();
  await sleep(700);
  let now = await st();
  check(Object.keys(now.players).filter((u) => u.startsWith('bot-')).length === 2, 'robots took the two empty teams');

  let ben = null;
  let speedPlayed = false;
  let robotBuzzes = 0;
  const seen = [];
  let last = '';
  const deadline = Date.now() + 6 * 60_000;
  while (Date.now() < deadline) {
    now = await st();
    const { s, teams, players } = now;
    const key = `${s.phase}:${s.question?.key ?? ''}:${s.round}`;
    const fresh = key !== last;
    last = key;
    if (fresh) log(key, s.question?.mechanic ?? '');
    if (fresh && s.question) {
      if (!practice.has(s.question.prompt)) throw new Error('Not a practice question: ' + s.question.prompt);
      if (s.phase === 'question' || s.phase === 'final') seen.push(s.question.prompt);
    }
    if (s.phase === 'over') break;
    if (s.phase === 'question' && s.question.mechanic === 'speed') {
      if (s.judging && players[teams[s.judging].captain]?.name.startsWith('Robot')) robotBuzzes++;
      if (!speedPlayed && fresh) {
        speedPlayed = true; // win one before any robot can
        await sleep(2200);
        await ana.getByRole('button', { name: 'Buzz' }).dispatchEvent('pointerdown');
        await ana.getByRole('button', { name: practice.get(s.question.prompt).answer, exact: true }).click({ timeout: 4000 });
        await tv.waitForFunction(() => window.__engine.state.phase === 'reveal');
        await shot(tv, 'speed-reveal');
      }
      await sleep(250);
    } else if ((s.phase === 'question' || s.phase === 'final') && fresh) {
      const q = practice.get(s.question.prompt);
      await sleep(800);
      if (q.mechanic === 'closest') await ana.fill('#num', String(q.answer));
      if (q.mechanic === 'survey') for (let i = 0; i < 3; i++) await ana.fill(`input[aria-label="Guess ${i + 1}"]`, q.answers[i].text);
      if (q.mechanic === 'final') await ana.fill('#txt', q.answer);
      await shot(tv, q.mechanic);
      await ana.getByRole('button', { name: 'Lock team answer' }).click();
      if (ben && (await st()).s.phase === s.phase) await ben.getByRole('button', { name: /Lock/ }).first().click({ timeout: 1500 }).catch(() => {});
    } else if (s.phase === 'wager' && fresh) {
      await ana.getByRole('button', { name: 'All in', exact: true }).click();
      await ana.getByRole('button', { name: 'Lock wager' }).click();
      if (ben) {
        await ben.getByRole('button', { name: 'All in', exact: true }).click();
        await ben.getByRole('button', { name: 'Lock wager' }).click();
      }
    } else if (s.phase === 'standings' && fresh && s.round === 1) {
      await tv.reload();
      await tv.waitForFunction(() => window.__engine?.state.phase === 'standings', null, { timeout: 15000 });
      check(await tv.evaluate(() => window.__engine.practice), 'a reloaded TV comes back to the practice game');
      const before = (await st()).teams;
      ben = await join('Ben', code);
      await sleep(1500);
      now = await st();
      const uid = Object.keys(now.players).find((u) => now.players[u].name === 'Ben');
      const [t, team] = Object.entries(now.teams).find(([, x]) => x.members[uid]);
      check(before[t].captain.startsWith('bot-') && team.captain === uid && Object.keys(team.members).length === 1, 'a late joiner takes over from a robot');
      check(team.score === before[t].score && Object.keys(now.players).filter((u) => u.startsWith('bot-')).length === 1, 'and keeps its score');
      await sleep(1500);
      await shot(tv, 'standings');
      await tv.keyboard.press('Space');
    } else if (['intro', 'reveal', 'standings', 'finalReveal'].includes(s.phase)) {
      if (fresh && s.phase === 'reveal') log('given', JSON.stringify(s.reveal.given), 'points', JSON.stringify(s.reveal.points));
      if (fresh && s.phase === 'finalReveal') log('given', JSON.stringify(s.reveal.given), JSON.stringify(s.reveal.notes));
      await sleep(1600); // Next is ignored for 1.5 s after a change
      await tv.keyboard.press('Space');
      await sleep(300);
    } else await sleep(250);
  }
  check(now.s.phase === 'over', 'the game reached the final results');
  check(new Set(seen).size === 9, 'nine different practice questions were played');
  log('robot buzzes seen:', robotBuzzes);
  await sleep(4500);
  await shot(tv, 'over');
  check((await tv.evaluate(() => localStorage.getItem('play:history'))) === realHistory, 'the real game history is untouched');
  await tv.getByRole('button', { name: 'Play again, same teams' }).click();
  await sleep(800);
  now = await st();
  check(now.s.phase === 'lobby' && !Object.keys(now.players).some((u) => u.startsWith('bot-')) && Object.keys(now.players).length === 2, 'robots leave when it returns to the lobby');

  await tv.goto(BASE + '/host');
  await tv.waitForSelector('text=133 questions loaded', { timeout: 10000 }).catch(() => {});
  check(!(await tv.evaluate(() => window.__engine)), 'the real game page does not pick up the practice room');
  await shot(tv, 'real-splash');
  await browser.close();
  if (errors.length) throw new Error('Page errors:\n' + errors.join('\n'));
  log('PASSED');
})().catch((e) => {
  console.error(e.message, errors);
  process.exit(1);
});
