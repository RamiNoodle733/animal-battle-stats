# When a day starts

A new day starts at midnight on the player's own clock, like Wordle. Everybody gets the same fights for the same date.

| File | What it is |
|---|---|
| `lib/game-day.mjs` | The one place that counts days, for the browser, the server and the Workers |
| `server/player-clock.js` | Puts the player's clock around every request, and keeps an account's furthest day |
| `astro/src/scripts/auth.js` | Sends `X-Clock` (minutes from UTC, as `getTimezoneOffset()` gives them) and `X-Zone` |

- Day N is the calendar date December 22, 2026 plus N. The numbers never changed, so old links and saved games still fit.
- **Never count a day with `Date.now() / 86400000`, `toISOString().slice(0, 10)` or `dayStart` from anywhere else.** Take `dayNumber()`,
  `dayIndex()`, `dateKey()` and `dayStart()` from `lib/game-day.mjs`.
- A day never goes back. The browser keeps `abs:day`, the account `gameDay`. Whoever flies west keeps the later date until the
  calendar catches up. A clock can be at most one day ahead of UTC and two behind.
- A request without `X-Clock` (an old page, a sign-in's way back) counts in UTC and never moves an account's day.
  Every new call to an account's API has to send it: `test/player-clock.test.js` looks for the ones that forgot.
- An open day's answers are on a clock somewhere until noon UTC the day after. Nothing public may tell them before that.
- Accounts made before December 29, 2026, 10:30 UTC keep their free days in UTC, so nobody lost an hour.

What doesn't follow the player's clock: the weekly table (everybody's week ends Monday, 08:00 UTC, from January 4, 2027), the
counters (`docs/tally.md`), emails, Reddit's daily post and the edition on YouTube, which has its own code.
