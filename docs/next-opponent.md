# "You fight this next. What is it?"

`/guess` shows a close piece of a photo of one of the next day's opponents. One guess, locked in. When the new day has begun the camera moves back, and they learn whether they were right: 300 BattlePoints and 60 XP, or 50
and 10 for coming back (`astro/src/lib/next-pay.mjs`, [ECONOMY.md](ECONOMY.md)). It's there to bring people back the next day.

It has its own screen. For its first day (December 27, 2026) it stood under the score of Extreme Diff, and whoever came back to
play took it for the game. Now the score is followed by "Play 7 more fights" and nothing of the guess.

## The direct way

`/guess` redirects to `/extreme-diff?utm_source=video&utm_medium=short-address&utm_campaign=guess#guess`.
It opens the photo at once, also when the seven fights are finished; then the button below says "Play 7 more fights".
An unanswered earlier guess gets its reveal first. “Guess the next one” leads back to the photo.
“Play today’s fights” opens the usual explanation. At local midnight a locked guess offers “Look” and an empty one reloads.
`guess_open`, `guess_locked` and `guess_play` count this route alongside the usual photo and guess counts.

## Where it lives

| File | What it is |
|---|---|
| `lib/next-opponent.mjs` | Which animal: the first of that day's seven that is among the first 200 photos of `data/zoom.json` |
| `edge/worker.mjs` (`nextPhoto`) | `/api/next/<day>/<look>.webp` and `/api/next/<day>`: tomorrow's closest look and the one people guess from (`LOOK` in `next-pay.mjs`), and everything else once the day has begun |
| `lib/next-guess.js`, `api/auth.js` (`next-guess`, `next-open`), `lib/rewards.js` (`keepNext`, `claimNext`) | A guess in time: a signed receipt for a guest, kept in the account for a player. Paid once a day, for up to a week |
| `NextOpponent.astro`, `scripts/next-opponent.js` | The riddle, and what is sent when |
| `NextReveal.astro`, `scripts/next-reveal.js` | The answer on the opening screen |
| `extreme-diff-today.js`, `sw.js` | "Were you right?" on the home page's card and in the reminder |

- No file for the browser may use `lib/next-opponent.mjs` or give the animal away: `test/next-opponent-page.test.js`. The seven
  opponents of a day can still be worked out by somebody who reads the game's code, but not which one is in the photo.
- What a day has shown never changes, so new photos only go to the end of `data/zoom.json`: `test/next-opponent.test.js`.
- Counted (`docs/tally.md`): `next_seen`, `next_locked`, `next_remind`, `next_open`, `next_right`, `next_wrong` and `daily_back`,
  who finished yesterday's fights and is here again. Against the `puzzle_finish` of the day before it says whether this works.

`node scripts/next-opponent.proof.cjs "mongodb://127.0.0.1:27017/abs-next-test?replicaSet=rs"` pays on a test database, and
`node --test scripts/next-opponent.test.js` plays it in a browser after a build.

`/guess` also names the last animal on top of the page ("Last one: Hedgehog", the whole photo beside it), for everybody, also without a guess. Whoever still has a guess about it sees the answer first (`last()` in `next-opponent.js`).
