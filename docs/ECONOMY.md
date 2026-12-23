# The ABS economy on one page

One loop: **play Extreme Diff, get paid, unlock something people can see, show it off, come back when the next seven fights open.**

## What each thing is for

| Thing | Its one job | Where it comes from | Where it goes |
|---|---|---|---|
| **Extreme Diff** | The reason to come back every day | Seven new fights at midnight UTC (6 PM Central) | The biggest payout on the site |
| **Streak** | Not wanting to miss a day | Days in a row with a finished Extreme Diff | Adds to every payout, unlocks looks |
| **XP** | How much you've played. Never spent, never lost | Everything you do | Your level |
| **Level** | The number people see next to your name | XP | A few BattlePoints each time |
| **BattlePoints (BP)** | The only thing you spend | Everything you do | Frames, titles and cards, by name |
| **Quests** | Three small jobs that show you the rest of the site | Dealt from the date, the same for everyone | BP, XP and a chest for all three |
| **Titles** | What you did, in two words under your name | Earned by doing it, a few in the shop | Your profile and the rankings |
| **Frames** | How your player card looks | The shop, and long streaks | Your profile |
| **Cards** | Your collection, and your profile picture | Fights, tournaments, the card of the day, the shop | Your profile |

## What Extreme Diff pays

Rules: `lib/extreme-pay.mjs`. The browser uses them to show a guest what is waiting; the server uses them to pay.

| For | BattlePoints | XP |
|---|---|---|
| Finishing all seven | 200 | 100 |
| Your score (0 to 700) | the same number | a tenth of it |
| Each day in a row after the first, up to 10 | 20 | 5 |

- A normal day (score 400, third day in a row) pays 640 BP and 150 XP. The most one day can pay is 1,100 BP and 220 XP.
- For comparison, the best login day pays 250 BP and 50 XP, and the quest chest 120 BP and 60 XP. So even a bad day of Extreme Diff is about the biggest payout on the site.
- A first finish with a score of 100 or more pays for the first frame in the shop (300 BP) on the spot. The whole shop of looks (12,200 BP) is about three weeks of playing. Every card by name (about 51,000 BP more) takes about three and a half months.
- A game with fewer than four animals sent in pays nothing and does not count for the streak.
- One missed day a week is saved by the streak shield. Only accounts have it.
- Each day pays once per account. The server deals the day's fights again, plays the picks it was sent and works out the score itself. The browser's score is never read.
- A new account brings along what was already played on that device: every day counts for the streak and history, and the last seven days are paid. After that, only today's and yesterday's games are taken.

## Merged or cut

- **The daily login ladder** has the same job as Extreme Diff's streak. Its run carries into the account's one streak the first time a player saves a game, so nobody starts over.
- **The daily goals** (three calls, three votes, one reply) are quests under another name.
- **The Season Pass** ended on December 1, 2026. Season 1 looks stay with the people who earned them.

## Never

Nothing random, nothing sold for real money, nothing that changes a fight. Everyone keeps the XP, BP, cards, looks and streaks they have.
