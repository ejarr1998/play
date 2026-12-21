# Operation Play

Christmas party trivia for 6 to 12 people. The TV runs the show; everyone plays on their phone.

- **TV:** open `/host` on a laptop plugged into the TV. Sound comes from the TV.
- **Phones:** scan the QR code on the TV (or go to the site and type the 4-letter room code).
- **Question review:** `/review` lists every question with its answer and source. Mark each one Keep, Fix or Cut. Cut questions are left out of games straight away.

## The game

Up to 4 teams; a player on their own is a team of one. Each team has a captain. Teammates send ideas to the captain's phone and the captain locks the team's answer. If time runs out, whatever the captain had entered still counts.

| Round | How it works | Points |
|---|---|---|
| Closest Wins (5) | Guess a number without going over | 500 / 250 / 100 by closeness, +250 for exact, over = bust |
| Ranked (4) | Drag four things into order | 100 per item in place, +200 for all four |
| Speed Round (8) | The question types out word by word while the points drain from 1,000 to 100. Anyone can buzz. The buzzing team's captain gets 4 choices and 5 seconds. Wrong locks that team out and the question carries on for everyone else | What was on the line at the buzz |
| Survey Says ×2 (4) | Three guesses at the top answers | Share of people × 10, doubled |
| Final Wager | See the category, bet up to your score (or 500), then answer | ± the wager |

The host can change how many questions each round has in the lobby.

### Host keys (TV)

| Key | Does |
|---|---|
| Space, Enter or → | Next (skip the timer, flip the next survey answer, next question, next round) |
| M | Mute |
| F | Fullscreen |
| C / W | Speed Round override: mark the picking team correct / wrong |
| 1 to 4 | Final reveal: flip a team's right/wrong call (for a fair alternate answer) |

Move the mouse to show the control bar (End game, mute, fullscreen). If the TV's browser reloads or crashes, open `/host` again on the same laptop and it picks up where it was. Phones that lock or reload rejoin as the same player.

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
```

## Deploying (Firebase Hosting + Realtime Database rules)

One time:

```bash
npx firebase login
```

Then each time:

```bash
npm run deploy      # builds, then deploys hosting and database.rules.json to play-f6b40
```

The site goes to https://play-f6b40.web.app. In the Firebase console, check that **Authentication → Sign-in method → Anonymous** is enabled.

The app assumes the database URL is `https://play-f6b40-default-rtdb.firebaseio.com`. If the console shows a different one (for example ending in `firebasedatabase.app`), build with it:

```bash
VITE_DATABASE_URL=https://<your-db-url> npm run deploy
```

## How it's built

- React + Vite + TypeScript. Phones load only the player code; the TV and review pages load their own.
- Firebase Realtime Database for live state. The TV's browser is the game engine (`src/host/engine.ts`): it holds the answers privately, scores, and writes the public state. Phones write only their own suggestions, answers, buzzes and wagers, and `database.rules.json` enforces who may write what and when.
- Fair buzzing: each phone stamps its press in server time, corrected for its clock offset, and the engine orders buzzes by press time (capped at 1 second of latency credit).
- All animations are timed from the server time each phase began, so the TV and every phone hit the big moments together. Sounds are synthesized in the browser (no audio files).
- Questions live in `public/questions.json`. `npm test` validates every question.
