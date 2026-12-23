// Practice games against robots, start to finish, against the emulators. Same setup as game.cjs.
// Pack 1 is a short game: the TV reloads, and a second person joins halfway and must take over a
// robot's team. Packs 2 and 3 are played in full. All run side by side: `node practice.cjs [1] [2] [3]`.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../public', f), 'utf8')).questions;
const practice = new Map(load('practice.json').map((q) => [q.prompt, q]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`${who} console: ${m.text()}`));
};

async function play(browser, pack) {
  const short = pack === 1;
  const log = (...a) => console.log(new Date().toISOString().slice(14, 23), `pack ${pack}`, ...a);
  const check = (ok, what) => {
    if (!ok) throw new Error('FAILED: ' + what);
    log('ok:', what);
  };
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  watch(tv, 'TV');
  const shot = (page, name) => page.screenshot({ path: `${OUT}/practice${pack}-${name}.png` });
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
  await tv.waitForSelector('text=Practice game');
  await shot(tv, 'splash');
  await tv.getByRole('button', { name: 'Open the practice lobby' }).click();
  await tv.waitForFunction(() => window.__engine);
  const code = await tv.evaluate(() => window.__engine.code);
  check(await tv.getByRole('button', { name: 'Join on your phone first' }).isDisabled(), 'needs one person to start');
  const ana = await join('Ana', code);
  await sleep(1000);
  await tv.evaluate(() => window.__engine.setTeamCount(3));
  check((await tv.evaluate(() => window.__engine.priv.pack)) === 1, 'the first unplayed pack is picked');
  if (!short) await tv.getByRole('button', { name: `Pack ${pack}` }).click();
  check((await tv.getByText('Some will repeat').count()) === 0, 'a fresh pack repeats nothing');
  const target = { closest: 2, ranked: 1, speed: 4, survey: 1 };
  const plan = (await st()).s.plan;
  if (short) for (let i = 0; i < plan.length; i++) await tv.evaluate(([i, n]) => window.__engine.setRoundCount(i, n), [i, target[plan[i].mechanic]]);
  await sleep(500);
  await shot(tv, 'lobby');
  await tv.getByRole('button', { name: 'Start game', exact: true }).click();
  await sleep(700);
  let now = await st();
  check(Object.keys(now.players).filter((u) => u.startsWith('bot-')).length === 2, 'robots took the two empty teams');

  let ben = null;
  let speedPlayed = false;
  let robotBuzzes = 0;
  let howTo = false;
  const seen = [];
  let last = '';
  const deadline = Date.now() + 9 * 60_000;
  while (Date.now() < deadline) {
    now = await st();
    const { s, teams, players } = now;
    const key = `${s.phase}:${s.question?.key ?? ''}:${s.round}`;
    const fresh = key !== last;
    last = key;
    if (fresh) log(key, s.question?.mechanic ?? '');
    if (fresh && s.question) {
      // Push Your Luck shows no question while teams choose.
      if (s.question.stage !== 'choose' && practice.get(s.question.prompt)?.pack !== pack) throw new Error(`Not a pack ${pack} question: ${s.question.prompt}`);
      if (s.phase === 'question' && !['choose', 'tie'].includes(s.question.stage)) seen.push(s.question.prompt);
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
    } else if (s.phase === 'question' && s.question.stage) {
      if (fresh) {
        const answer = practice.get(s.question.prompt)?.answer;
        if (s.question.stage === 'choose') await sleep(600);
        for (const p of [ana, ben].filter(Boolean)) {
          if (s.question.stage === 'choose') {
            await p.getByRole('button', { name: /^Climb/ }).click();
            await p.getByRole('button', { name: /Lock in/ }).click();
          } else if (s.question.stage === 'answer') {
            await p.getByRole('button', { name: answer, exact: true }).click();
            await p.getByRole('button', { name: 'Lock team answer' }).click();
          } else if (await p.locator('#num').count()) {
            await p.fill('#num', String(answer));
            await p.getByRole('button', { name: 'Lock team answer' }).click();
          }
        }
        if (s.question.number === 3) await shot(tv, `luck-${s.question.stage}`);
      }
      await sleep(250);
    } else if (s.phase === 'question' && fresh) {
      const q = practice.get(s.question.prompt);
      await sleep(800);
      if (q.mechanic === 'closest') await ana.fill('#num', String(q.answer));
      if (q.mechanic === 'survey') for (let i = 0; i < 3; i++) await ana.fill(`input[aria-label="Guess ${i + 1}"]`, q.answers[i].text);
      await shot(tv, q.mechanic);
      await ana.getByRole('button', { name: 'Lock team answer' }).click();
      if (ben && (await st()).s.phase === s.phase) await ben.getByRole('button', { name: /Lock/ }).first().click({ timeout: 1500 }).catch(() => {});
      // In the full games, don't wait for the robots to think.
      if (!short) {
        await sleep(900);
        if ((await st()).s.phase === 'question') await tv.keyboard.press('Space');
      }
    } else if (short && s.phase === 'standings' && fresh && s.round === 1) {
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
    } else if (['intro', 'reveal', 'standings', 'climbIntro', 'climbHow', 'climbReady', 'climbReveal', 'tieReveal'].includes(s.phase)) {
      if (fresh && s.phase === 'reveal') log('given', JSON.stringify(s.reveal.given), 'points', JSON.stringify(s.reveal.points));
      if (fresh && s.phase === 'climbHow') {
        await sleep(4600);
        await shot(tv, 'luck-how');
        howTo = true;
      }
      await sleep(1600); // Next is ignored for 1.5 s after a change
      await tv.keyboard.press('Space');
      await sleep(300);
    } else await sleep(250);
  }
  check(now.s.phase === 'over', 'the game reached the final results');
  check(howTo, 'it ended with Push Your Luck, how-to-play included');
  check(new Set(seen).size === (short ? 8 + 6 : 5 + 4 + 8 + 4 + 6), `${new Set(seen).size} different questions were played, all from pack ${pack}`);
  log('robot buzzes seen:', robotBuzzes);
  await sleep(4500);
  await shot(tv, 'over');
  check((await tv.evaluate(() => localStorage.getItem('play:history'))) === realHistory, 'the real game history is untouched');
  await tv.getByRole('button', { name: 'Play again, same teams' }).click();
  await sleep(800);
  now = await st();
  check(now.s.phase === 'lobby' && !Object.keys(now.players).some((u) => u.startsWith('bot-')) && Object.keys(now.players).length === (short ? 2 : 1), 'robots leave when it returns to the lobby');
  check((await tv.evaluate(() => window.__engine.priv.pack)) === (short ? 2 : 1), 'the next unplayed pack is picked');
  await shot(tv, 'lobby-after');

  await tv.goto(BASE + '/host');
  await tv.getByRole('button', { name: 'Open the lobby' }).waitFor({ timeout: 10000 }); // loading and resuming are finished
  check(!(await tv.evaluate(() => window.__engine)), 'the real game page does not pick up the practice room');
  await shot(tv, 'real-splash');
}

(async () => {
  const want = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [1, 2, 3];
  const browser = await chromium.launch();
  const done = await Promise.allSettled(want.map((n) => play(browser, n)));
  await browser.close();
  done.forEach((d, i) => d.status === 'rejected' && console.error(`pack ${want[i]}`, d.reason));
  if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
  if (errors.length || done.some((d) => d.status === 'rejected')) process.exit(1);
  console.log('PASSED');
})();
