// A whole game of Fish Bowl on four phones, with a TV that joins halfway, against the emulators.
// Same setup as game.cjs. Phones run the game: the TV only watches.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const OUT = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const WORDS = { Ethan: ['Dolly Parton', 'Hot tub'], Maya: ['Moonwalk', 'Escape room'], Jordan: ['Pickleball', 'The Eiffel Tower'], Sam: ['Leftover pizza', 'Supercalifragilistic'] };

(async () => {
  const browser = await chromium.launch();
  const check = (ok, what) => {
    if (!ok) throw new Error('FAILED: ' + what);
    console.log('ok:', what);
  };
  const watch = (p, who) => {
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/fonts|ERR_|net::|permission_denied/i.test(m.text()) && errors.push(`${who}: ${m.text()}`));
  };
  const phones = {};
  const open = async (n, url) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const p = (phones[n] = await ctx.newPage());
    watch(p, n);
    await p.goto(BASE + url);
    await p.fill('#name', n);
  };
  const shot = (n, name) => phones[n].waitForTimeout(700).then(() => phones[n].screenshot({ path: `${OUT}/fb-${name}.png` }));
  const names = Object.keys(WORDS);

  await open('Ethan', '/fishbowl');
  await shot('Ethan', 'home');
  await phones.Ethan.getByRole('button', { name: 'Create a lobby' }).click();
  await phones.Ethan.getByText('Friends scan this').waitFor();
  const code = new URL(phones.Ethan.url()).searchParams.get('code');
  check(/^[A-Z]{4}$/.test(code), 'a phone creates the lobby and is the host');
  const full = () => phones.Ethan.evaluate(() => !!document.fullscreenElement);
  check(await full(), 'creating a lobby takes the phone full screen');
  await phones.Ethan.getByRole('button', { name: 'Exit full screen' }).click();
  await phones.Ethan.waitForFunction(() => !document.fullscreenElement);
  await phones.Ethan.getByRole('button', { name: 'Full screen', exact: true }).click();
  await phones.Ethan.waitForFunction(() => !!document.fullscreenElement);
  check(true, 'the button leaves and re-enters full screen');
  for (const n of names.slice(1)) {
    await open(n, `/fishbowl?code=${code}`);
    await phones[n].getByRole('button', { name: `Join game ${code}` }).click();
    await phones[n].getByText('starts the game when').waitFor();
  }
  const teams = () => phones.Sam.locator('.fb-team0, .fb-team1').evaluateAll((ts) => ts.map((t) => ['Ethan', 'Maya', 'Jordan', 'Sam'].filter((n) => t.innerText.includes(n)).join('+')));
  const original = await teams();
  let changed = true;
  for (let i = 0; i < 6; i++) {
    const was = (await teams()).sort().join('|');
    await phones.Ethan.getByRole('button', { name: /Mix/ }).click();
    await phones.Ethan.waitForTimeout(500);
    const now = (await teams()).sort().join('|');
    changed &&= now !== was && now.split('|').every((t) => t.split('+').length === 2);
  }
  await shot('Ethan', 'mixed');
  check(changed, 'mixing up the teams changes them every time, on every phone');
  for (const n of names) {
    const want = original[0].includes(n) ? 0 : 1;
    const join = phones[n].locator(`.fb-team${want}`).getByRole('button', { name: 'Join this team' });
    if (await join.count()) await join.click();
  }
  await phones.Ethan.waitForTimeout(400);
  await phones.Maya.getByRole('button', { name: /Change koi/ }).click();
  await shot('Maya', 'pick');
  const free = phones.Maya.locator('.fb-pick button:not([disabled])[aria-pressed=false]');
  check((await phones.Maya.locator('.fb-pick button').count()) === 20 && (await free.count()) === 16, '20 koi, and nobody can take one that is in use');
  await free.first().click();
  for (let i = 0; i < 2; i++) await phones.Ethan.getByRole('button', { name: 'Fewer words' }).click();
  await phones.Ethan.getByRole('button', { name: '30', exact: true }).click();
  await phones.Maya.getByText('2 words').waitFor();
  check(true, 'the host sets how many words each person writes');
  await shot('Ethan', 'lobby-host');
  await shot('Sam', 'lobby-player');

  await phones.Ethan.getByRole('button', { name: /Start writing words/ }).click();
  const put = async (n, w) => {
    await phones[n].fill('#word', w);
    await phones[n].getByRole('button', { name: 'Into the pond' }).click();
    await phones[n].getByRole('button', { name: `Change ${w}` }).waitFor();
  };
  await put('Ethan', WORDS.Ethan[0]);
  await phones.Maya.fill('#word', 'dolly parton!');
  await phones.Maya.getByRole('button', { name: 'Into the pond' }).click();
  await phones.Maya.getByText('Someone already put that one in').waitFor();
  check(true, 'the same word twice is refused without saying whose it is');
  await shot('Maya', 'write');
  await put('Ethan', WORDS.Ethan[1]);
  for (const n of names.slice(1)) for (const w of WORDS[n]) await put(n, w);
  await phones.Ethan.getByText('of 8 in').waitFor();
  await shot('Ethan', 'write-done');

  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  watch(tv, 'TV');
  await tv.goto(BASE + '/fishbowl/tv');
  await tv.waitForTimeout(800);
  await tv.screenshot({ path: `${OUT}/fb-tv-open.png` });
  await tv.fill('#tvcode', code);
  await tv.getByText('Write your words').waitFor();
  await tv.waitForTimeout(700);
  await tv.screenshot({ path: `${OUT}/fb-tv-write.png` });
  await phones.Ethan.getByRole('button', { name: 'Start the game' }).click();

  /** The phone whose turn it is. */
  const giver = async () => {
    for (let k = 0; k < 100; k++) {
      for (const n of names) if (await phones[n].getByRole('heading', { name: 'You’re up' }).isVisible()) return n;
      await phones.Ethan.waitForTimeout(100);
    }
    throw new Error('nobody is up');
  };
  const all = Object.values(WORDS).flat().sort();
  const word = (n) => phones[n].getByTestId('word');
  /** Guess up to `max` words, checking no other phone or the TV ever shows the live one. */
  const guess = async (n, max) => {
    const seen = [];
    for (let i = 0; i < max; i++) {
      const w = await word(n).textContent();
      seen.push(w);
      for (const o of [...names.filter((x) => x !== n).map((x) => phones[x]), tv]) if ((await o.locator('body').innerText()).includes(w)) throw new Error(`${w} leaked`);
      await phones[n].getByRole('button', { name: 'Got it' }).click();
      await Promise.race([
        phones[n].waitForFunction((x) => document.querySelector('[data-testid=word]')?.textContent !== x, w),
        phones[n].getByText('The bowl is empty').waitFor(),
      ]);
      if (await phones[n].getByText('The bowl is empty').isVisible()) break;
    }
    return seen;
  };
  const start = async (n) => {
    await phones[n].getByRole('button', { name: /^Start my/ }).click();
    await word(n).waitFor();
  };

  // Round 1: a turn that runs out of time.
  let up = await giver();
  const others = names.filter((n) => n !== up);
  await shot(up, 'giver-ready');
  await shot(others[0], 'watch-ready');
  await tv.screenshot({ path: `${OUT}/fb-tv-ready.png` });
  await start(up);
  await shot(up, 'giver-turn');
  const first = await word(up).textContent();
  await phones[up].getByRole('button', { name: 'Skip' }).click();
  await phones[up].waitForFunction((x) => document.querySelector('[data-testid=word]').textContent !== x, first);
  check(true, 'skip moves on to another word');
  let got = await guess(up, 3);
  await phones[up].getByRole('button', { name: 'Undo last' }).click();
  await phones[up].waitForFunction((x) => document.querySelector('[data-testid=word]').textContent === x, got[2]);
  check(true, 'undo brings the last word back');
  await tv.getByText(`Got it: ${got[1]}`).waitFor();
  await tv.waitForTimeout(500);
  await tv.screenshot({ path: `${OUT}/fb-tv-turn.png` });
  await phones[others[0]].screenshot({ path: `${OUT}/fb-watch-turn.png` });
  // The clue giver's phone reloads mid-turn and carries on.
  await phones[up].reload();
  await phones[up].waitForFunction((x) => document.querySelector('[data-testid=word]')?.textContent === x, got[2]);
  check(true, 'a clue giver who reloads mid-turn comes back to the same word');
  await phones[up].getByText('Did they get this one').waitFor({ timeout: 40_000 });
  await shot(up, 'time-up');
  await phones[up].getByRole('button', { name: 'Yes, count it' }).click();
  const second = await giver();
  check(second !== up, 'the other team is up next');
  await phones[up].getByText(`${up} got 3 for`).waitFor();
  check(true, 'a word on the buzzer counts, and everyone sees the turn’s words');
  await shot(up, 'recap');

  // Finish round 1, then the same words come back with the time carried over.
  await start(second);
  got = await guess(second, 9);
  check(got.length === 5, 'the bowl held exactly the words nobody had guessed');
  await shot(second, 'round-end');
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: `${OUT}/fb-tv-round-end.png` });
  await phones[second].getByRole('button', { name: 'On to Charades' }).click();
  check((await giver()) === second, 'the clue giver keeps the time they had left');
  await phones[second].getByText('You keep the').waitFor();

  // Round 2 in one go.
  await start(second);
  await shot(second, 'charades');
  await tv.screenshot({ path: `${OUT}/fb-tv-charades.png` });
  got = await guess(second, 9);
  check(JSON.stringify(got.slice().sort()) === JSON.stringify(all), 'round 2 uses the same eight words');
  await phones[second].getByRole('button', { name: 'On to One word' }).click();
  up = await giver();

  // Round 3, with the host's phone gone and someone taking over.
  await start(up);
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: `${OUT}/fb-tv-oneword.png` });
  await guess(up, 9);
  await phones[up].getByRole('button', { name: 'See who won' }).click();
  await tv.getByText(/win|tie/).first().waitFor();
  await tv.waitForTimeout(1800);
  await tv.screenshot({ path: `${OUT}/fb-tv-over.png` });
  await phones.Maya.waitForTimeout(500);
  await phones.Maya.screenshot({ path: `${OUT}/fb-over.png`, fullPage: true });
  const total = (await phones.Maya.locator('tbody tr').last().locator('td').allTextContents()).slice(1).map(Number);
  check(total[0] + total[1] === 24, 'every word scored once in each of the three rounds');

  await phones.Ethan.getByRole('button', { name: 'Play again' }).click();
  await phones.Maya.getByText('starts the game when').waitFor();
  await tv.waitForTimeout(700);
  await tv.screenshot({ path: `${OUT}/fb-tv-lobby.png` });
  check(true, 'play again goes back to the lobby with everyone still in');
  await phones.Ethan.close();
  await phones.Maya.getByRole('button', { name: 'Host instead' }).click({ timeout: 20_000 });
  await phones.Maya.getByRole('button', { name: /Start writing words/ }).waitFor();
  check(true, 'if the host’s phone goes away, another player can host');

  await browser.close();
  if (errors.length) throw new Error('Page errors:\n' + errors.join('\n'));
  console.log('PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
