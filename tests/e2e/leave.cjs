// After a game: leaving, staying, and following the TV to a new room, against the emulators.
// Same setup as game.cjs. Runs the real game and practice side by side: `node leave.cjs [host] [practice]`.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const errors = [];

async function play(browser, page) {
  const check = (ok, what) => {
    if (!ok) throw new Error('FAILED: ' + what);
    console.log(page, 'ok:', what);
  };
  const watch = (p, who) => {
    p.on('pageerror', (e) => errors.push(`${page} ${who}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/fonts|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`${page} ${who}: ${m.text()}`));
  };
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  watch(tv, 'TV');
  await tv.goto(`${BASE}/${page}`);
  await tv.getByRole('button', { name: /^Open the (practice )?lobby$/ }).click();
  await tv.waitForFunction(() => window.__engine);
  const room = () => tv.evaluate(() => window.__engine.code);
  const first = await room();
  const ctx = {};
  const phones = {};
  /** Names on each team, captain first, once the TV agrees. */
  const names = (n) =>
    tv.waitForFunction((want) => {
      const e = window.__engine;
      const t = e.activeTeamIds().map((id) => Object.keys(e.teams[id].members ?? {}).map((u) => (e.teams[id].captain === u ? '*' : '') + e.players[u]?.name));
      return t.flat().length === want && Object.keys(e.players).length === want && t;
    }, n).then((h) => h.jsonValue());
  const join = async (n) => {
    ctx[n] = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const p = (phones[n] = await ctx[n].newPage());
    watch(p, n);
    await p.goto(`${BASE}/?code=${first}`);
    await p.fill('#name', n);
    await p.getByRole('button', { name: /join/i }).click();
    await tv.waitForFunction((x) => Object.values(window.__engine.players).some((q) => q.name === x), n);
  };
  for (const n of ['Ana', 'Ben', 'Cat', 'Dan']) await join(n);
  await names(4);

  // Pair Ana's phone as the host's remote.
  await tv.evaluate((n) => {
    const e = window.__engine;
    const u = Object.keys(e.players).find((x) => e.players[x].name === n);
    return e.write({ remoteKey: 'testkey', [`remotes/${u}`]: 'testkey' });
  }, 'Ana');
  await phones.Ana.getByRole('button', { name: 'HOST' }).waitFor();
  await phones.Ana.screenshot({ path: `${OUT}/leave-${page}-lobby.png` });

  // Leaving from the lobby, as captain: the teammate takes over.
  const before = await names(4);
  const pair = before.find((t) => t.length === 2 && !t.includes('*Ana') && !t.includes('Ana'));
  const cap = pair.find((n) => n[0] === '*').slice(1);
  const mate = pair.find((n) => n[0] !== '*');
  await phones[cap].getByRole('button', { name: 'Leave game' }).click();
  await phones[cap].getByRole('button', { name: 'Join the game' }).waitFor();
  const after = await names(3);
  check(after.some((t) => t.length === 1 && t[0] === '*' + mate), 'a captain who leaves hands over to a teammate');
  check((await phones[cap].inputValue('#code')) === first, 'the join screen still has the code filled in');
  await phones[cap].getByRole('button', { name: 'Join the game' }).click();
  await names(4);
  check(true, 'and can come straight back');
  await phones[cap].getByRole('button', { name: 'Leave game' }).click();
  await names(3);
  await phones[cap].goto(BASE + '/');
  await phones[cap].getByRole('button', { name: 'Join the game' }).waitFor();
  check(true, 'reopening the site after leaving does not rejoin');

  // The final screen.
  const over = () => tv.evaluate(() => window.__engine.setState({ phase: 'over', question: null, reveal: { points: {}, notes: {}, given: {} }, deadline: null }));
  await over();
  await phones.Ana.getByText('Stay here to play again').waitFor();
  await phones.Ana.waitForTimeout(600);
  await phones.Ana.screenshot({ path: `${OUT}/leave-${page}-final.png`, fullPage: true });
  await tv.getByRole('button', { name: 'Play again, same teams' }).click();
  await phones.Ana.getByText('waiting on the host').waitFor();
  check((await names(3)).flat().length === 3, 'Play again keeps everyone who stayed');

  // New room: one phone leaves, one is asleep, the others follow.
  await over();
  const here = ['Ana', 'Ben', 'Cat', 'Dan'].filter((n) => n !== cap);
  const asleep = here.find((n) => n !== 'Ana' && n !== mate);
  await phones[mate].getByRole('button', { name: 'Leave game' }).click();
  await names(2);
  await phones[asleep].close();
  await tv.getByRole('button', { name: 'New room' }).click();
  await tv.waitForFunction((c) => window.__engine.code !== c && Object.keys(window.__engine.players).length === 1, first);
  const second = await room();
  check((await names(1)).flat()[0] === '*Ana', 'a phone that stayed follows to the new room');
  check(new URL(phones.Ana.url()).searchParams.get('code') === second, 'with the new code in its address');
  await phones.Ana.getByRole('button', { name: 'HOST' }).waitFor();
  check(true, "and is still the host's remote");
  phones[asleep] = await ctx[asleep].newPage();
  watch(phones[asleep], asleep);
  await phones[asleep].goto(`${BASE}/?code=${first}`);
  check((await names(2)).flat().some((n) => n.endsWith(asleep)), 'a phone that was asleep follows when it wakes');
  check(await phones[mate].getByRole('button', { name: 'Join the game' }).isVisible(), 'a phone that left stays out');

  // The TV was reloaded on the final screen, so it opens the next room from the start page.
  await over();
  await tv.reload();
  await tv.getByRole('button', { name: /^Open the (practice )?lobby$/ }).click();
  await tv.waitForFunction((c) => window.__engine && window.__engine.code !== c, second);
  await names(2);
  check(true, 'phones follow after a TV reload too');
}

(async () => {
  const want = process.argv.slice(2).length ? process.argv.slice(2) : ['host', 'practice'];
  const browser = await chromium.launch();
  const done = await Promise.allSettled(want.map((p) => play(browser, p)));
  await browser.close();
  done.forEach((d, i) => d.status === 'rejected' && console.error(want[i], d.reason));
  if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
  if (errors.length || done.some((d) => d.status === 'rejected')) process.exit(1);
  console.log('PASSED');
})();
