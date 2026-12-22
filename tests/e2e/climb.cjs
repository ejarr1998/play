// Push Your Luck playtest, end to end against the emulators (`npm run emulators`, `npm run dev:emu`).
// Scenarios run side by side: `node tests/e2e/climb.cjs [full] [tie] [late]`. Screenshots land in tests/e2e/shots.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../public', f), 'utf8')).questions;
const bank = [...load('climb.json'), ...load('questions.json')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

async function setup(browser, name, players, teams = 4) {
  const watch = (p, who) => {
    p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`${name} ${who}: ${m.text()}`));
  };
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  watch(tv, 'TV');
  await tv.goto(BASE + '/climb');
  await tv.getByRole('button', { name: 'Open the lobby' }).click();
  await tv.waitForFunction(() => window.__engine);
  const code = await tv.evaluate(() => window.__engine.code);
  if (teams !== 4) await tv.getByRole('button', { name: `${teams} teams` }).click();
  const phones = {};
  for (const n of players) {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true })).newPage();
    watch(p, n);
    await p.goto(BASE + '/?code=' + code);
    await p.fill('#name', n);
    await p.getByRole('button', { name: /join/i }).click();
    await tv.waitForFunction((x) => Object.values(window.__engine.players).some((q) => q.name === x), n);
    phones[n] = p;
  }
  await sleep(500);
  const st = () => tv.evaluate(() => JSON.parse(JSON.stringify({ s: window.__engine.state, teams: window.__engine.teams })));
  const phase = (ph, stage) => tv.waitForFunction(([p, g]) => window.__engine.state.phase === p && (!g || window.__engine.state.question?.stage === g), [ph, stage], { timeout: 45000 });
  let n = 0;
  const shot = async (label, who = Object.keys(phones)) => {
    n++;
    const base = `${OUT}/${name}-${String(n).padStart(2, '0')}-${label}`;
    await tv.screenshot({ path: `${base}-TV.png` });
    for (const w of who) await phones[w].screenshot({ path: `${base}-${w}.png` });
  };
  const log = (m) => console.log(new Date().toISOString().slice(14, 19), name, m);
  let last = '';
  const poll = setInterval(() => st().then(({ s }) => { const k = `${s.phase} ${s.question?.key ?? ''}`; if (k !== last) log((last = k)); }, () => clearInterval(poll)), 400);
  const next = async () => { await sleep(1600); await tv.keyboard.press('Space'); };
  return { tv, phones, st, phase, shot, next };
}

/** One team of two against three robots, all six questions, with a TV and phone reload on the way. */
async function full(browser) {
  const { tv, phones, st, phase, shot, next } = await setup(browser, 'full', ['Ana', 'Ben']);
  await tv.evaluate(() => { const e = window.__engine; const u = Object.keys(e.players).find((x) => e.players[x].name === 'Ben'); return e.movePlayer(u, e.teamOf(Object.keys(e.players).find((x) => e.players[x].name === 'Ana'))); });
  await tv.getByRole('button', { name: "You're last" }).click();
  await sleep(400);
  await shot('lobby', ['Ana']);
  await tv.getByRole('button', { name: 'Start the round' }).click();
  await phase('climbIntro');
  await sleep(3400);
  await shot('intro');
  await next();
  await phase('climbHow');
  const began = (await st()).s.phaseAt;
  for (const at of [4600, 7500, 12500, 18000, 23500, 27000]) {
    await tv.waitForFunction((x) => Date.now() >= x, began + at);
    await shot(`how-${at}`, at === 4600 ? ['Ana'] : []);
  }
  await phase('climbReady'); // moves on by itself, and waits there for the host
  await sleep(1800);
  await shot('rules');
  await tv.keyboard.press('h');
  await phase('climbHow');
  await next(); // skipping lands on the rules card, not the first question
  await phase('climbReady');
  await next();
  const plan = [null, 'climb', 'bank', 'climb', 'bank', 'climb'];
  const right = [true, true, false, true, true, false];
  let expect = { safe: 3100, pot: 0 };
  for (let i = 0; i < 6; i++) {
    if (plan[i]) {
      await phase('question', 'choose');
      if (i === 1) {
        await tv.reload();
        await tv.waitForFunction(() => window.__engine?.state.question?.stage === 'choose');
        await phones.Ben.reload();
      }
      const word = plan[i] === 'climb' ? /^Climb/ : /^Bank/;
      await phones.Ben.getByRole('button', { name: /^Climb/ }).click();
      await sleep(250);
      await phones.Ana.getByRole('button', { name: word }).click();
      await sleep(300);
      if (i === 2) await shot('choose');
      await phones.Ana.getByRole('button', { name: /Lock in/ }).click();
      await phase('climbChoices');
      await sleep(900);
      await sleep(1700);
      if (i === 2) await shot('choices');
    }
    await phase('question', 'answer');
    const { s } = await st();
    const q = bank.find((x) => x.prompt === s.question.prompt);
    assert.equal(q.step, i + 1);
    assert(!q.reserve, 'reserve question in a playtest');
    assert(!JSON.stringify(s.question).includes('"answer":"' + q.answer), 'answer leaked');
    const pick = right[i] ? q.answer : q.choices[0];
    await phones.Ben.getByRole('button', { name: pick, exact: true }).click();
    await sleep(250);
    await phones.Ana.getByRole('button', { name: new RegExp('^' + pick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
    await sleep(300);
    if (i === 2) await shot('answer');
    await phones.Ana.getByRole('button', { name: 'Lock team answer' }).click();
    await phase('climbReveal');
    const v = s.climb.values[i];
    if (plan[i] === 'bank') expect = { safe: expect.safe + expect.pot + (right[i] ? v / 4 : 0), pot: 0 };
    else expect = { safe: expect.safe, pot: right[i] ? expect.pot + v : 0 };
    const c = (await st()).s.climb;
    const mine = Object.entries((await st()).teams).find(([, t]) => Object.keys(t.members).some((u) => !u.startsWith('bot-')))[0];
    assert.deepEqual({ safe: c.safe[mine], pot: c.pot[mine] }, expect, `question ${i + 1}`);
    await sleep(2400);
    if (i === 3 || i === 5) await shot(`reveal${i + 1}-early`, []);
    await sleep(3200);
    if ([0, 2, 5].includes(i)) await shot(`reveal${i + 1}`);
    await next();
  }
  await tv.waitForFunction(() => window.__engine.state.phase === 'over' || window.__engine.state.question?.stage === 'tie', null, { timeout: 15000 });
  if ((await st()).s.phase === 'over') {
    await sleep(3500);
    await shot('over');
    const mine = Object.values((await st()).teams).find((t) => Object.keys(t.members).some((u) => !u.startsWith('bot-')));
    assert.equal(mine.score, expect.safe + expect.pot);
    await tv.getByRole('button', { name: /Play again/ }).click();
    await phase('lobby');
    await sleep(500);
    assert(!(await tv.evaluate(() => Object.keys(window.__engine.players).some((u) => u.startsWith('bot-')))), 'robots left behind');
    await tv.getByRole('button', { name: 'Start the round' }).click();
    await phase('climbIntro');
  }
}

/** Two real teams tie on the last question and settle it on one number. */
async function tie(browser) {
  const { tv, phones, st, phase, shot, next } = await setup(browser, 'tie', ['Cat', 'Dan'], 2);
  await tv.getByRole('button', { name: 'Start the round' }).click();
  await phase('climbIntro');
  // Jump to the last question, level on points.
  await tv.evaluate(() => { const e = window.__engine; const c = e.state.climb; return e.setState({ climb: { ...c, step: 5, safe: { t0: 6000, t1: 6000 }, pot: { t0: 800, t1: 800 } } }); });
  await tv.evaluate(() => window.__engine.setState({ question: { key: 'stub', mechanic: 'climb', stage: 'answer', category: 'Test', prompt: 'Skipped ahead', number: 1, of: 6, choices: ['A', 'B', 'C', 'D'] }, reveal: { answer: 'A', points: {}, notes: {}, given: {} }, phase: 'climbReveal' }));
  await next();
  await phase('question', 'choose');
  for (const p of Object.values(phones)) { await p.getByRole('button', { name: /^Climb/ }).click(); await p.getByRole('button', { name: /Lock in/ }).click(); }
  await phase('question', 'answer');
  const live = (await st()).s;
  const item = bank.find((x) => x.prompt === live.question.prompt);
  for (const p of Object.values(phones)) { await p.getByRole('button', { name: item.answer, exact: true }).click(); await p.getByRole('button', { name: 'Lock team answer' }).click(); }
  await phase('climbReveal');
  await sleep(3500);
  await next();
  await phase('question', 'tie');
  await sleep(700);
  await shot('question');
  const cq = (await st()).s.question;
  const a = bank.find((x) => x.prompt === cq.prompt).answer;
  await phones.Cat.fill('#num', String(a + 3));
  await phones.Cat.getByRole('button', { name: 'Lock team answer' }).click();
  await sleep(400);
  await phones.Dan.fill('#num', String(a - 3)); // same distance, later lock
  await phones.Dan.getByRole('button', { name: 'Lock team answer' }).click();
  await phase('tieReveal');
  await sleep(4000);
  await shot('reveal');
  const { s, teams } = await st();
  const cat = Object.entries(teams).find(([t]) => s.climb.tie.values[t] === a + 3)[0];
  assert.equal(s.climb.tie.winner, cat);
  await next();
  await phase('over');
  await sleep(3500);
  await shot('over');
  const end = (await st()).teams;
  assert.equal(end[cat].score - Object.entries(end).find(([t]) => t !== cat)[1].score, 50);
}

/** Nobody touches a phone: points are banked, not lost, and the votes stand in for a silent captain. */
async function late(browser) {
  const { tv, phones, st, phase, shot, next } = await setup(browser, 'late', ['Eve', 'Fay'], 2);
  await tv.evaluate(() => { const e = window.__engine; const id = (n) => Object.keys(e.players).find((x) => e.players[x].name === n); return e.movePlayer(id('Fay'), e.teamOf(id('Eve'))); });
  await tv.getByRole('button', { name: 'Start the round' }).click();
  await phase('climbIntro');
  const mine = Object.entries((await st()).teams).find(([, t]) => Object.keys(t.members).length === 2)[0];
  await tv.evaluate((m) => { const e = window.__engine; const c = e.state.climb; return e.setState({ climb: { ...c, step: 2, pot: { ...c.pot, [m]: 1200 } }, question: { key: 'stub', mechanic: 'climb', stage: 'answer', category: 'Test', prompt: 'Skipped ahead', number: 1, of: 6, choices: ['A', 'B', 'C', 'D'] }, reveal: { answer: 'A', points: {}, notes: {}, given: {} }, phase: 'climbReveal' }); }, mine);
  await next();
  await phase('question', 'choose');
  await phase('climbChoices'); // the full 20 seconds run out
  let c = (await st()).s.climb;
  assert.equal(c.choice[mine], 'bank');
  assert(c.late[mine]);
  await sleep(2500);
  await shot('banked');
  await phase('question', 'answer');
  const live = (await st()).s;
  const item = bank.find((x) => x.prompt === live.question.prompt);
  await phones.Fay.getByRole('button', { name: item.answer, exact: true }).click(); // teammate only
  await phase('climbReveal');
  const after = (await st()).s.climb;
  assert(after.result[mine].right, "a teammate's vote counts when the captain is silent");
  assert.equal(after.pot[mine], 0);
  assert.equal(after.safe[mine], c.safe[mine] + 1200 + c.values[2] / 4);
}

(async () => {
  const all = { full, tie, late };
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(all);
  const browser = await chromium.launch();
  const done = await Promise.allSettled(want.map((n) => all[n](browser).then(() => console.log('ok', n))));
  await browser.close();
  done.forEach((d, i) => d.status === 'rejected' && console.error('FAILED', want[i], d.reason));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  process.exit(errors.length || done.some((d) => d.status === 'rejected') ? 1 : 0);
})();
