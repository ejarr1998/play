// Full test game: one TV and five phones play every round type against the emulators.
// Start `npm run emulators` and `npm run dev:emu` first, then `npm run e2e`. Screenshots land in tests/e2e/shots.
// `PACK=5 npm run e2e` plays pack 5 (default 1). Every question asked must come from that pack.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || require('path').join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const bank = JSON.parse(fs.readFileSync(require('path').join(__dirname, '../../public/questions.json'), 'utf8')).questions;
bank.push(...JSON.parse(fs.readFileSync(require('path').join(__dirname, '../../public/climb.json'), 'utf8')).questions);
const byPrompt = (p, climb = false) => bank.find((q) => q.prompt === p && (q.mechanic === 'climb') === climb);
const PACK = Number(process.env.PACK || 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(14, 23), ...a);
let shotN = 0;
const errors = [];

(async () => {
  const browser = await chromium.launch();
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', (e) => errors.push('TV: ' + e.message));
  tv.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push('TV console: ' + m.text()));
  await tv.goto(BASE + '/host' + (process.env.FINAL ? '?final=' + process.env.FINAL : ''));
  await tv.getByRole('button', { name: 'Open the lobby' }).click();
  await tv.waitForFunction(() => window.__engine);
  const code = await tv.evaluate(() => window.__engine.code);
  log('room', code);
  const st = () => tv.evaluate(() => JSON.parse(JSON.stringify({ s: window.__engine.state, teams: window.__engine.teams })));

  const names = ['Ana', 'Ben', 'Cat', 'Dan', 'Eve'];
  const phones = {};
  for (const n of names) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(n + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push(n + ' console: ' + m.text()));
    await p.goto(BASE + '/?code=' + code);
    await p.fill('#name', n);
    await p.getByRole('button', { name: /join/i }).click();
    phones[n] = p;
  }
  await sleep(1500);
  // 3 teams
  await tv.evaluate(() => window.__engine.setTeamCount(3));
  await sleep(800);
  // shrink rounds: closest 2, ranked 1, speed 3, survey 1
  const plan = (await st()).s.plan;
  const target = { closest: 2, ranked: 1, speed: 3, survey: 1 };
  for (let i = 0; i < plan.length; i++) await tv.evaluate(([i, n]) => window.__engine.setRoundCount(i, n), [i, target[plan[i].mechanic]]);
  await sleep(500);
  const shot = async (label, who = ['TV', 'Ana']) => {
    shotN++;
    for (const w of who) {
      const page = w === 'TV' ? tv : phones[w];
      await page.screenshot({ path: `${OUT}/${String(shotN).padStart(2, '0')}-${label}-${w}.png` });
    }
  };
  if ((await tv.evaluate(() => window.__engine.priv.pack)) !== 1) throw new Error('a new TV should start on pack 1');
  if ((await tv.getByRole('button', { name: /^Pack \d/ }).count()) !== 7) throw new Error('the lobby should offer seven packs');
  await tv.getByRole('button', { name: `Pack ${PACK}` }).click();
  await sleep(300);
  await shot('lobby', ['TV', 'Ana', 'Eve']);

  const roles = async () => {
    const { s, teams } = await st();
    const players = await tv.evaluate(() => JSON.parse(JSON.stringify(window.__engine.players)));
    const nameOf = (uid) => players[uid]?.name;
    const out = {};
    for (const [t, team] of Object.entries(teams)) {
      out[t] = { captain: nameOf(team.captain), mates: Object.keys(team.members || {}).map(nameOf).filter((x) => x !== nameOf(team.captain)) };
    }
    return out;
  };
  const R = await roles();
  log('teams', JSON.stringify(R));
  await tv.evaluate(() => window.__engine.start());

  let lastKey = '';
  let speedN = 0;
  let guard = 0;
  while (guard++ < 200) {
    const { s, teams } = await st();
    const key = s.phase + ':' + (s.question?.key ?? '') + ':' + s.round;
    if (key === lastKey && !['reveal', 'question'].includes(s.phase)) { await sleep(300); continue; }
    const fresh = key !== lastKey;
    lastKey = key;
    if (fresh && s.question && s.question.stage !== 'choose' && s.question.mechanic !== 'final') {
      const asked = byPrompt(s.question.prompt, s.question.mechanic === 'climb' && s.question.stage !== 'tie');
      if (asked?.pack !== PACK) throw new Error(`Not a pack ${PACK} question: ${s.question.prompt}`);
    }
    if (fresh) log('phase', s.phase, s.question?.mechanic ?? '', s.question?.number ?? '', s.round);
    if (s.phase === 'intro') {
      await sleep(1500); await shot('intro-r' + s.round); await tv.keyboard.press('Space'); await sleep(600);
    } else if (['climbIntro', 'climbHow', 'climbReady', 'climbReveal', 'tieReveal'].includes(s.phase)) {
      await sleep(s.phase === 'climbReveal' ? 5200 : 3500);
      await shot(s.phase, ['TV', R.t0.captain]);
      await tv.keyboard.press('Space'); // skips the how-to: tests/e2e/climb.cjs watches all of it
      await sleep(600);
    } else if (s.phase === 'question' && s.question.mechanic === 'climb') {
      if (!fresh) { await sleep(300); continue; }
      const q = byPrompt(s.question.prompt, s.question.stage !== 'tie');
      await sleep(600);
      for (const [k, t] of Object.keys(R).entries()) {
        const cap = phones[R[t].captain];
        if (s.question.stage === 'choose') {
          await cap.getByRole('button', { name: k === 1 ? /^Bank/ : /^Climb/ }).click();
          await cap.getByRole('button', { name: /Lock in/ }).click();
        } else if (s.question.stage === 'answer') {
          const right = k < 2 || s.question.number % 2 === 1;
          await cap.getByRole('button', { name: right ? q.answer : q.choices[0], exact: true }).click();
          await cap.getByRole('button', { name: 'Lock team answer' }).click();
        } else if (s.climb.tie.teams.includes(t)) {
          await cap.fill('#num', String(q.answer + k));
          await cap.getByRole('button', { name: 'Lock team answer' }).click();
        }
      }
      await sleep(400);
    } else if (s.phase === 'question' && s.question.mechanic !== 'speed') {
      if (!fresh) { await sleep(400); continue; }
      const q = byPrompt(s.question.prompt);
      await sleep(900);
      const teamIds = Object.keys(R);
      for (const [k, t] of teamIds.entries()) {
        const cap = phones[R[t].captain];
        const mate = R[t].mates[0] && phones[R[t].mates[0]];
        if (q.mechanic === 'closest') {
          const guess = [Math.round(q.answer * 0.98), q.answer + 50, Math.round(q.answer * 0.9)][k];
          if (mate) { await mate.fill('#num', String(guess)); await mate.getByRole('button', { name: /^Send/ }).click(); await sleep(500); }
          if (k === 0) await shot('closest-question', ['TV', R[t].captain, ...(R[t].mates[0] ? [R[t].mates[0]] : [])]);
          if (mate) await cap.getByRole('button', { name: new RegExp(String(guess).split('').join(',?')) }).first().click();
          else await cap.fill('#num', String(guess));
          await sleep(300);
        } else if (q.mechanic === 'ranked') {
          if (k === 0) await cap.getByRole('button', { name: /Move .* down/ }).first().click();
          if (k === 0) await shot('ranked-question', ['TV', R[t].captain]);
        } else if (q.mechanic === 'survey') {
          const g = [[q.answers[0].text, 'xyzzy', q.answers[2].text], [q.answers[1].text], ['nothing', 'nope', 'nah']][k];
          for (let i = 0; i < g.length; i++) await cap.fill(`input[aria-label="Guess ${i + 1}"]`, g[i]);
          if (k === 0) await shot('survey-question', ['TV', R[t].captain]);
        }
        if (q.mechanic === 'survey' && k === 1) {
          // Only one guess: the main button stays disabled; the small link locks on purpose.
          if (!(await cap.getByRole('button', { name: /Add 2 more guesses/ }).isDisabled())) throw new Error('survey lock should wait for 3 guesses');
          await cap.getByRole('button', { name: /Lock with just 1/ }).click();
        } else await cap.getByRole('button', { name: 'Lock team answer' }).click();
        await sleep(300);
      }
      await sleep(400);
      await shot('locked-' + q.mechanic, ['TV', R.t0.captain, R.t0.mates[0] || R.t0.captain]);
    } else if (s.phase === 'question' && s.question.mechanic === 'speed') {
      if (!fresh) { await sleep(300); continue; }
      speedN++;
      const q = byPrompt(s.question.prompt);
      // wait for ~5 words
      await sleep(1500 + 5 * 320);
      await shot('speed-typing', ['TV', 'Ana']);
      if (speedN === 1) {
        // t0 mate buzzes and picks wrong (any teammate can pick); then t1 buzzes and is right
        const m0 = phones[R.t0.mates[0] || R.t0.captain];
        await m0.getByRole('button', { name: 'Buzz' }).dispatchEvent('pointerdown');
        await sleep(900);
        await shot('speed-judging', ['TV', R.t0.captain, R.t0.mates[0] || R.t0.captain, R.t1.captain]);
        const wrong = q.choices[0];
        await m0.getByRole('button', { name: wrong, exact: true }).click();
        await sleep(1500);
        await shot('speed-wrong', ['TV', R.t0.captain, R.t0.mates[0] || R.t0.captain]);
        await sleep(1500);
        await phones[R.t1.captain].getByRole('button', { name: 'Buzz' }).dispatchEvent('pointerdown');
        await sleep(900);
        await phones[R.t1.captain].getByRole('button', { name: q.answer, exact: true }).click();
      } else if (speedN === 2) {
        // two teams buzz near-simultaneously; first one times out (no pick) => next in queue
        await phones[R.t2.captain].getByRole('button', { name: 'Buzz' }).dispatchEvent('pointerdown');
        await phones[R.t0.captain].getByRole('button', { name: 'Buzz' }).dispatchEvent('pointerdown');
        await sleep(7000);
        const { s: s2 } = await st();
        log('after timeout judging=', s2.judging, 'lockedOut=', JSON.stringify(s2.lockedOut));
        await shot('speed-queue', ['TV', R.t2.captain]);
        if (s2.judging) await phones[R[s2.judging].captain].getByRole('button', { name: q.answer, exact: true }).click();
      } else {
        // nobody buzzes: let it run out
        log('letting speed q run out');
      }
      await sleep(500);
    } else if (s.phase === 'reveal') {
      if (fresh) {
        const m = s.question.mechanic;
        await sleep(m === 'closest' ? 2500 : 1200);
        await shot('reveal-mid-' + m, ['TV', R.t0.captain]);
        await sleep(m === 'ranked' ? 9000 : m === 'closest' ? 4500 : 2000);
        await shot('reveal-end-' + m, ['TV', R.t0.captain, R.t1.captain, R.t2.captain]);
        log('points', JSON.stringify(s.reveal.points), JSON.stringify(s.reveal.notes));
      }
      if (s.question.mechanic === 'survey') {
        // flip all slots
        const n = s.reveal.board.length;
        for (let i = 0; i < n; i++) { await tv.keyboard.press('Space'); await sleep(1200); }
        await shot('reveal-survey-flipped', ['TV', R.t0.captain, R.t1.captain, R.t2.captain]);
        const { s: s3 } = await st();
        log('survey points', JSON.stringify(s3.reveal.points));
      }
      await tv.keyboard.press('Space');
      await sleep(800);
    } else if (s.phase === 'standings') {
      if (s.round === 1) {
        // The TV browser reloads mid-game: it must pick up where it was.
        log('reloading TV');
        await tv.reload();
        await tv.waitForFunction(() => window.__engine && window.__engine.state.phase === 'standings', null, { timeout: 15000 });
        // and a phone reloads too
        await phones.Ana.reload();
        await phones.Ana.waitForSelector('text=Eyes on the TV', { timeout: 15000 });
        log('reloads ok');
      }
      await sleep(4500); await shot('standings-r' + s.round, ['TV', 'Ana']); await tv.keyboard.press('Space'); await sleep(600);
    } else if (s.phase === 'wager') {
      await sleep(1000);
      const amounts = ['All in', 'None', null];
      for (const [k, t] of Object.keys(R).entries()) {
        const cap = phones[R[t].captain];
        if (amounts[k]) await cap.getByRole('button', { name: amounts[k], exact: true }).click();
        if (k === 2) await shot('wager', ['TV', R[t].captain, ...(R[t].mates[0] ? [R[t].mates[0]] : [])]);
        await cap.getByRole('button', { name: 'Lock wager' }).click();
      }
      await sleep(2500);
    } else if (s.phase === 'final') {
      if (!fresh) { await sleep(400); continue; }
      const q = byPrompt(s.question.prompt);
      const ans = [q.answer, 'wrong guess', (q.accept && q.accept[0]) || q.answer.toLowerCase()];
      for (const [k, t] of Object.keys(R).entries()) {
        const cap = phones[R[t].captain];
        await cap.fill('#txt', ans[k]);
        await cap.getByRole('button', { name: 'Lock team answer' }).click();
      }
      await shot('final', ['TV', R.t0.captain]);
      await sleep(1500);
    } else if (s.phase === 'finalReveal') {
      await sleep(5000); await shot('final-reveal-mid', ['TV', R.t0.captain]);
      await sleep(9000); await shot('final-reveal-end', ['TV', R.t0.captain, R.t1.captain, R.t2.captain]);
      log('final points', JSON.stringify(s.reveal.points));
      await tv.keyboard.press('Space'); await sleep(1500);
    } else if (s.phase === 'over') {
      await sleep(3000); await shot('over', ['TV', R.t0.captain, R.t1.captain]);
      if (s.finale === 'climb') {
        const wrong = Object.keys(teams).filter((t) => teams[t].score - s.climb.start[t] !== s.reveal.points[t]);
        if (!s.climb || wrong.length) throw new Error('final scores do not add up: ' + wrong);
      }
      log('scores', JSON.stringify(Object.fromEntries(Object.entries(teams).map(([t, v]) => [t, v.score]))));
      break;
    } else {
      await sleep(400);
    }
  }
  log('errors', errors.length ? '\n' + errors.join('\n') : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e); console.error(errors.join('\n')); process.exit(1); });
