# Operation Play

[![Test and deploy](https://github.com/ejarr1998/play/actions/workflows/deploy.yml/badge.svg)](https://github.com/ejarr1998/play/actions/workflows/deploy.yml)

Christmas party trivia for 6 to 12 people. The TV runs the show; everyone plays on their phone.

- **TV:** open `/host` on a laptop plugged into the TV. Sound comes from the TV.
- **Phones:** scan the QR code on the TV (or go to the site and type the 4-letter room code).
- **Packs:** the questions come in seven packs, each a whole game ending in Push Your Luck. Pick one in the lobby; the next unplayed pack is picked for you, and each shows New or Played. Packs hold a few extra Speed Round questions, so replaying one isn't identical.
- **Practice:** open `/practice` instead of `/host`. Same game, different questions (`public/practice.json`), ending in Push Your Luck. The questions come in three packs, each exactly one whole game; pick one in the lobby. After a game the next unplayed pack is picked for you. And robots play any team without a person on it, so one phone is enough. It never uses up questions in the real game.
- **After a game:** phones that stay on the final screen follow the TV, both to the next game and to a new room. Leave game (final screen and lobby) takes a player off their team.
- **Question review:** `/review` lists every question with its answer and source. Mark each one Keep, Fix or Cut. Cut questions are left out of games straight away.

## Fish Bowl

A second game in this repo, at `/fishbowl`. Two teams guess the same bowl of words three times: describe it, then charades, then one word. It needs only phones: whoever creates the lobby is the host, sets how many words everyone writes, and starts the game. `/fishbowl/tv` is an optional big screen; type the room code there to show the timer and scores.

- Code is in `src/fishbowl`, loaded only at that address. It borrows sign-in, server time, room codes and phone buzzing from the trivia game and changes none of it. Its rooms live under `fishbowl/` in the database, apart from the trivia game's `rooms/`.
- No device is the engine. The rules are plain functions in `src/fishbowl/game.ts`, and whichever phone acts (the host's or the clue giver's) runs one inside a database transaction. If the clue giver's phone dies, another phone ends the turn 15 seconds after time runs out. If the host's drops off, anyone in the game can take over.
- Words stay private. The database rules let only their writer read them, plus the clue giver during their own turn.
- The 20 koi players choose from are in `src/fishbowl/characters.ts`; the pond is in `src/fishbowl/art.ts`.
- `npm run e2e:fishbowl` plays a whole game on four phones and a TV.

## The game

Up to 4 teams; a player on their own is a team of one. Each team has a captain. Teammates send ideas to the captain's phone and the captain locks the team's answer. If time runs out, whatever the captain had entered still counts.

| Round | How it works | Points |
|---|---|---|
| Closest Wins (5) | Guess a number without going over | 500 / 250 / 100 by closeness, +250 for exact, over = bust |
| Ranked (4) | Drag four things into order | 100 per item in place, +200 for all four |
| Speed Round (8) | The question types out word by word while the points drain from 1,000 to 100. Anyone can buzz. The buzzing team gets 4 choices on every phone and 5 seconds; the first tap from anyone on the team counts. Wrong locks that team out and the question carries on for everyone else | What was on the line at the buzz |
| Survey Says ×2 (4) | Three guesses at the top answers | Share of people × 10, doubled |
| Push Your Luck (final) | Six questions, each worth more. Before each, climb for full points or bank what you have | Right: full value if climbing, a quarter if banking. A miss while climbing drops you to your last bank |

The host can change how many questions each round has in the lobby.

**No repeats, good mix.** The TV laptop remembers every question it has shown, so back-to-back games (even in a new room) move on to the next unplayed pack. Replaying a pack uses its unseen questions first, then repeats, and the lobby says so. Each round spreads its questions across topics (Christmas, Indiana, sports, pop culture, history and science, food), avoids the same topic twice in a row, and leans away from topics the game has already had.

### Host keys (TV)

| Key | Does |
|---|---|
| Space, Enter or → | Next (skip the timer, flip the next survey answer, next question, next round). Ignored for 1.5 s after the screen changes, so a double press can't skip a question |
| M | Mute |
| F | Fullscreen |
| C / W | Speed Round override: mark the picking team correct / wrong |
| 1 to 4 | Final reveal: flip a team's right/wrong call (for a fair alternate answer) |
| U | Undo closing answers early: reopens the question with its time back (for 20 seconds) |
| R | Phone remote: shows a one-time QR to run the game from your phone |

Move the mouse to show the control bar (End game, mute, fullscreen). If the TV's browser reloads or crashes, open `/host` again on the same laptop and it picks up where it was. Phones that lock or reload rejoin as the same player. If a captain's phone stays offline for 15 seconds mid-game, an online teammate becomes captain automatically and picks up the team's draft answer.

### Phone remote

Press R (or Phone remote in the control bar) and scan the QR with your own phone. That phone gets Next, mute, end game, the lobby team controls, the Speed Round override and the final-answer marks. The QR works once: when a phone pairs, the TV changes its secret key, so anyone else who scans the same code is refused. The database rules only accept commands from paired phones. The host can also join as a player from the same phone; a gold HOST button then opens the remote over their game. The remote never shows anything the TV isn't already showing. Disconnect from the same TV card. The TV still needs one click for sound after it loads (a browser rule).

## Running it

```bash
npm install
npm run dev:emu     # app on http://localhost:5173 against local emulators
npm run emulators   # in a second terminal: Firebase Auth + Realtime Database emulators
```

The emulators need Java 21 or newer. `npm run dev` (without `:emu`) talks to the real Firebase project.

### Tests

```bash
npm test            # scoring, bank validation, question content
npm run test:rules  # security rules, run against the emulators
npm run e2e         # full game with one TV and five phones (needs emulators + dev:emu running, and Playwright)
npm run e2e:practice # practice game with one phone against robots (same setup)
```

## Deploying

Every push to the default branch runs the tests and, if they pass, deploys the site and `database.rules.json` to Firebase project `play-f6b40` (`.github/workflows/deploy.yml`). The site is at https://play-f6b40.web.app.

One-time setup, so GitHub can deploy:

1. Firebase console → ⚙ **Project settings** → **Service accounts** → **Generate new private key**. A `.json` file downloads.
2. GitHub → this repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`. Value: the whole contents of that file.
3. Delete the downloaded file. Anyone holding it can change your Firebase project.

Until the secret exists, pushes still run the tests and skip the deploy. To deploy without pushing anything: **Actions** → **Test and deploy** → **Run workflow**.

Also check that **Authentication → Sign-in method → Anonymous** is enabled in the Firebase console.

The app assumes the database address is `https://play-f6b40-default-rtdb.firebaseio.com`. If the console shows a different one (for example ending in `firebasedatabase.app`), add it as a repository **variable** (not a secret) named `VITE_DATABASE_URL`.

To deploy by hand instead: `npx firebase login`, then `npm run deploy`.

## How it's built

- React + Vite + TypeScript. Phones load only the player code; the TV and review pages load their own.
- Firebase Realtime Database for live state. The TV's browser is the game engine (`src/host/engine.ts`): it holds the answers privately, scores, and writes the public state. Phones write only their own suggestions, answers, buzzes and wagers, and `database.rules.json` enforces who may write what and when.
- Fair buzzing: each phone stamps its press in server time, corrected for its clock offset, and the engine orders buzzes by press time (capped at 1 second of latency credit).
- All animations are timed from the server time each phase began, so the TV and every phone hit the big moments together. Sounds are synthesized in the browser (no audio files).
- Questions live in `public/questions.json` and `public/climb.json`. `pack` (1 to 7) says which game a question belongs to; ones without a pack are only for the Final Wager and `/climb`, or sit out because they repeat or spoil another question (practice ones in `public/practice.json`). `npm test` validates every question.

## Push Your Luck (the final round)

Open `/climb` on the TV to play only this round. Robots take any team nobody joins. Rules and point
values are in `src/lib/climb.ts`, the round itself in `src/host/climb.ts`, and the questions in
`public/climb.json` (the ones marked `reserve` are kept out of playtests). It uses the same database
paths and rules as every other round. Practice games end with it too, using their own questions from
`public/practice.json`. `/host?final=wager` ends the game with the older Final Wager instead;
`DEFAULT_FINALE` in `src/lib/bank.ts` sets which one is normal.

The round opens with a title card, then a 29-second how-to-play (`src/host/screens/ClimbHowTo.tsx`,
timings in `HOW_TIMING`) and a rules card that waits for the host. Next skips the how-to; H replays it.

End-to-end check: `node tests/e2e/climb.cjs` with the emulators running.
