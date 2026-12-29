# The ABS economy on one page

One loop: **play Extreme Diff, get paid, unlock something people can see, show it off, come back when the next seven fights open.**

## What each thing is for

| Thing | Its one job | Where it comes from | Where it goes |
|---|---|---|---|
| **Extreme Diff** | The reason to come back every day | Seven new fights at midnight, your time | The biggest payout on the site |
| **Next opponent** | A reason to come back tomorrow | One of tomorrow’s seven opponents, seen from very close | A bit more than the best daily gift when it’s right |
| **Mystery Fighter** | Something to play after the seven fights | One hidden animal a day, changing with the fights | About as much as an Extreme Diff day |
| **Rare Spawn** | Something to play after the seven fights, and to send | Seven questions a day, the same for everybody | A little less than an Extreme Diff day |
| **Animal Bracket** | Something to send to friends or a class | 61 numbered brackets of 16 animals, the same for everybody | The same for everybody who finishes one, for the first one of a day |
| **Animals I could beat** | An opinion to send around | 5 lists of 20 animals to sort into five tiers | The same for everybody who finishes a list, for the first one of a day |
| **Don't Wake the Lion** | Something to play with friends at the same time | Live parties of 2 to 8 | A bit less than the daily games, for three games a day |
| **Streak** | Days in a row | Finish any daily game and the day counts. | Adds to each daily game's payout and unlocks looks |
| **XP** | How much you've played. Never spent, never lost | Paid actions and games | Your level and both rankings |
| **Level** | The number people see next to your name | XP | BattlePoints and new places for your animal |
| **BattlePoints (BP)** | The only thing you spend | Everything you do | Frames, titles and cards, by name |
| **Quests** | Three small jobs that show you the rest of the site | Dealt from the date, the same for everyone | BP, XP and a chest for all three |
| **Rivals** | Somebody to beat today | Players you add by name, or whoever sent you a link | Their scores on your start and score screens |
| **Leagues** | Friends who play every day in one table | Whoever opens a league's link and types a name, no account needed (`lib/leagues.js`) | Today, this week and all time. It pays nothing |
| **Daily gift** | A small thank you for turning up | One tap a day, 20 to 250 BP over 7 days | BP and a little XP |
| **Titles** | What you did, in two words under your name | Earned by doing it, a few in the shop | Your profile and the rankings |
| **Player number** | Having been here first | The first 100 people to finish a day with an account, in that order | An ear tag on your profile and in the ten best |
| **Frames** | How your player card looks | The shop, long streaks and one great day | Your profile |
| **Cards** | Your collection, and your profile picture | Fights, tournaments, the card of the day, the shop | Your profile |

## Levels and places

The displayed level is the higher of the saved level and the current curve for lifetime XP since `prestigeFrom` (zero before the first prestige). Reads never rewrite progress. The next grant pays any missing level BattlePoints once. Only fresh XP counts toward the week and only newly crossed levels appear at the end of a round.

At level 100 the profile offers prestige. One guarded write pays 1,000 BattlePoints, advances the badge and starts the same curve again. Extra XP carries through, including full climbs. Each level pays again, even those crossed immediately. A badge earned before climbs existed keeps its number and starts the climb without another 1,000. All places stay open. White is the fifth and final color. Lifetime XP, weekly XP, records and inventory stay put. Connecting accounts combines their badges, balances and unfinished progress without paying for levels twice.

[Levels](/rewards#levels) shows the road. The level and name of each place live in `data/grounds.json`, the photo credits in `data/ground-credits.json` (only the rewards page loads those). A player stands in the highest place they have opened until they choose one on their profile. The server checks the choice and saves only its slug in `economy.place`. A closed or unknown choice falls back to the highest open place. Guests see where their waiting XP would put them when they join.

The background follows the player in comments, rankings, leagues, rivals, the profile and their own Extreme Diff land fights. Water fights keep their usual scene. Places cost nothing and never change a result.

## The week

The first unmuted player with a public name and positive XP on the finished table wears gold for the next week.
They pick once from land animals with at least three close wins against them. An eligible profile animal stands in until then.
That animal opens each day’s first ordinary extra round of Extreme Diff. Pay and daily fights stay the same.

The first week starts Sunday, December 27, 2026 at 6 PM Central. From January 4, every Monday at 08:00 UTC the weekly table starts again at zero. All account XP counts when the server awards it, including games saved at signup. Only players above zero appear. Whoever reached the same total first goes ahead.

The all-time table uses lifetime XP, then account ID so a restart cannot change a tie. BattlePoints are private and neither table pays anything.

## Days in a row

Finish any daily game and the day counts. The list in `lib/daily-run.mjs` covers Extreme Diff (all seven fights, at least four animals sent), Mystery Fighter (find the animal or use all eight tries) and Rare Spawn (all seven questions, at least four accepted answers, in any language). Extra, unlimited and friend-made rounds and the daily gift cannot add days.

Each local date counts once. Every qualifying game that day gets 20 BP and 5 XP for each day after the first, up to ten bonus days. The shield covers one missed date when you next finish a game, then recharges for seven days. A covered date adds no points or days.

`economy.run` holds the last game date, days, best and last shield use. The first read compares the combined history with the live game and old gift counters and keeps the best record. The old per-game saves and gift steps continue independently for rollback. The highest shared run unlocks the day rewards below.

Guests see the combined days on their device. On sign-in, the server replays unclaimed games together before paying them. The first import can bring 60 days of history per game. Only the last seven dates pay. Later claims for that game can add today and yesterday in order.

## What Extreme Diff pays

Rules: `lib/extreme-pay.mjs`. The browser uses them to show a guest what is waiting; the server uses them to pay.

| For | BattlePoints | XP |
|---|---|---|
| Finishing all seven | 200 | 100 |
| Your score (0 to 700) | the same number | a tenth of it |
| Each day in a row after the first, up to 10 | 20 | 5 |
| Each extra round after the seven, the first 5 of a day | 50 | 40 |

- A normal day (score 400, third day in a row) pays 640 BP and 150 XP. The most one day can pay is 1,100 BP and 220 XP, and five extra rounds add 250 BP and 200 XP.
- An extra round pays the same whatever it scores, so nobody has to look anything up. It counts for no streak, no place on the site and no rival. The browser sends the round's number and the picks; the server deals that round again and pays each number once a day (`checkRounds` in `lib/extreme.js`, `addRounds` in `lib/extreme-pay.mjs`). A guest's rounds wait on the device, five at the most. Rounds from a set or a friend's link don't pay.
- A guest is shown the level an account would start with, next to "Sign up" and on the sign-up page (`astro/src/lib/guest-level.mjs`). It adds up only what the server pays the moment that account exists: the week's daily games, the extra rounds and the picks. A pick's pay and the level steps are repeated there for the browser, and `test/guest-level.test.js` compares them with the server's.
- For comparison, the best daily gift is 250 BP and 50 XP, and the quest chest pays 150 BP and 90 XP. So even a bad day of Extreme Diff is about the biggest payout on the site.
- A first finish with a score of 100 or more pays for the first frame in the shop (300 BP) on the spot. The whole shop of looks (12,200 BP) is about three weeks of playing. Every card by name (about 51,000 BP more) takes about three and a half months.
- A game with fewer than four animals sent in pays nothing and does not count for the streak.
- Each day pays once per account. The server deals the day's fights again, plays the picks it was sent and works out the score itself. The browser's score is never read.
- A new account brings along what was already played on that device: every day counts for the streak and history, and the last seven days are paid. The server checks that each game could have been played, but only the device knows when it was, so it brings 60 days at most.
- After that, only today's and yesterday's games are taken, in order: once today's is saved, yesterday's can't be added.

## What Next opponent pays

After the seven fights, guess the animal in the close-up before midnight, your time. The first guess on the account counts, even if a guest brings a different guess with a signed receipt. When the new day starts, the photo zooms out. Open it then or up to seven days later. Each day pays once per account.

| Result | BattlePoints | XP |
|---|---|---|
| Right | 300 | 60 |
| Wrong | 50 | 10 |

The amounts in `astro/src/lib/next-pay.mjs` are fixed. This adds nothing to streaks, quests or titles.

## What Mystery Fighter pays

Rules: `payFor` in `astro/src/lib/mystery.mjs`, used by the browser and the server like the ones above.

| For | BattlePoints | XP |
|---|---|---|
| Finishing the day's game | 100 | 60 |
| Finding the animal on the first try | 800 | 80 |
| Each try more | 100 less | 10 less |
| Each day in a row after the first, up to 10 | 20 | 5 |

- Found on the fourth try, third day in a row: 640 BP and 120 XP, the same as a normal day of Extreme Diff.
- Only the day's animal pays. Extra ones and the ones a friend hid are for fun, so nobody has to play them.
- Each day pays once per account. The server looks up who was hiding and refuses a game that couldn't have been played (`lib/mystery.js`).

## What One Ton pays

After at least three animals, finishing the daily run pays 100 BattlePoints and 60 XP plus 20 BattlePoints and 2 XP per win. A confirmed stop finishes a run. A shorter run still gets a place. One save per account and local day, through seven days back. Only daily XP counts for the week. No streak. Practice and older challenges never pay or rank.

## What Rare Spawn pays

Rules: `payFor` in `astro/src/lib/rare-day.mjs`, used by the browser and the server like the ones above.

FERAL pays like Rare Spawn once a day after seven fights with at least four animals sent. The server replays every pick.
It counts for the shared streak and uses no extra round. The three-game checklist stays the same.

| For | BattlePoints | XP |
|---|---|---|
| Finishing the day's seven questions | 100 | 60 |
| Your score (0 to 700) | the same number | a tenth of it |
| Each day in a row after the first, up to 10 | 20 | 5 |

- A normal day (score 250, third day in a row) pays 390 BP and 95 XP. The most one day can pay is 1,000 BP and 180 XP.
- It's a free contest about what somebody knows, and everybody is paid for their own score. More questions after the seven pay nothing.
- A game with fewer than four animals pays nothing and doesn't count for the streak.
- Each day pays once per account. The browser sends the words somebody typed, and the server judges every one of them again with the day's questions (`lib/rare.js`).

## What a party of Don't Wake the Lion pays

Rules: `payFor` in `lib/lion-pay.mjs`, used by the browser and the server.

| For | BattlePoints | XP |
|---|---|---|
| Playing a party to the end | 100 | 60 |
| Your animals' points (up to 700) | the same number | a tenth of them |

- The first three parties of a day pay, by the day they were played. A normal one (eight animals, 200 points) pays 300 BP and 80 XP.
- Everybody is paid for what they named. Winning pays nothing extra.
- A party needs two phones. Playing alone pays nothing.
- The browser can't make a game up: the room that ran it judged every animal and signs what each person did (`edge/party-room.mjs`). The server checks the signature (`lib/lion.js`) and pays each game once per account. A guest keeps the signed games on the device for seven days, until they make an account.

## What a list of animals you could beat pays

**200 BattlePoints and 80 XP for sorting all 20, the same for everybody** (`PAY` in `astro/src/lib/beat.mjs`). What somebody picks changes nothing: brave, shy or right, it pays the same. Only the first list of a local day pays, and each list counts once. The server looks whether the list exists and all 20 picks are there (`lib/beat.js`); `claimRound` in `lib/rewards.js` pays for it and for the bracket.

## What the Animal Bracket pays

**400 BattlePoints and 100 XP for finishing one, the same for everybody** (`PAY` in `astro/src/lib/bracket.mjs`).

- **A right answer never pays anything, and neither does beating a friend.** Owner rule: a prize for whoever says right who will win isn't allowed, even when taking part is free ([IslamQA 177510](https://islamqa.info/en/answers/177510), [334296](https://islamqa.info/en/answers/334296)). A free contest about what somebody knows is fine ([89746](https://islamqa.info/en/answers/89746)). So this is a quiz: every question shows the facts, every fight has one right answer that is there already, nothing is random, and the points are only for the score.
- Only the first bracket of a local day pays, and each bracket counts once. If several come in together, say after somebody made an account, there is one payment and all of them count as done.
- The server looks whether the bracket exists and all 15 answers are there (`lib/bracket.js`). It never reads points or amounts from the browser.
- "Just watch the fights" pays nothing, because nothing was filled in.
- The first payment makes a copy of the save (`savebackups`), like the first one of every other game.

## What calling a fight pays

**25 BattlePoints, 10 XP and the card of the animal you backed, the same right or wrong** (`matchup_call` in `lib/economy.js`), for the first 25 calls of a day. The card comes with every call, also after that.

- Until December 2026 a wrong call paid 10 and a right one 15 to 35, growing with every right call in a row. Somebody who is right three times out of four got 18 on average, nine times out of ten 25. So 25 is the middle of the old amounts, and only somebody who is nearly always right gets less now.
- The reason is the one above: no prize for saying right who will win.
- Every pick in a tournament is such a call too, at most 25 of them.
- A guest's picks are worth the same. They wait on the device for up to seven days, and once there is an account the browser sends them one by one like any other call. So the server settles each of them, and the 25 a day hold there too.
- "You called it!", the number of right calls and the streak are still counted and shown. Nothing is paid or unlocked for them.
- Three looks that came with 5, 10 and 15 right calls in a row come with 5, 25 and 50 calls now. Whoever had one keeps it: it has always been written into the save in the same moment it was earned.
- To go back to the old way, revert the one commit that brought this. The saves need nothing: right calls and streaks were counted the whole time.

## What a streak and a great day unlock

| What | How |
|---|---|
| Locked In title | 3 days in a row |
| Low HP frame, Regular title | 7 days in a row |
| Streak Sparks frame | 14 days in a row |
| Loyal Pack frame | 30 days in a row |
| Clutch frame | 450 in one day |
| Certified Powerscaler title | 520 in one day |
| 1 HP Menace title | 620 in one day |

The Rewards page shows the next one as a health bar that fills a piece a day.

## One page for all of it

`/rewards` has two halves: **Today** (Extreme Diff and the streak, three quests, the daily gift) and **Shop** (every look goes on your own card before you spend anything). They sit side by side on a laptop, with a switch between them on a phone. `/rewards#shop` opens the shop and `/rewards#frame_gold` tries that look on.

## Merged or cut

- **The daily gift** keeps its seven payment steps. Taking it does not advance the daily games or spend their shield.
- **The daily goals** (three calls, three votes, one reply) were quests under another name. The 60 BP and 80 XP they paid are in the first quest and the chest, so a full day pays the same as before.
- **The Season Pass** ended on December 1, 2026. Season 1 looks stay with the people who earned them, and tiers they reached can still be claimed.

## VIP when enabled

Extreme Diff and One Ton share one allowance. A guest has one extra round or run per game day. An account has five, unlimited only on its first three game days or with VIP (`lib/allowance.mjs`). With VIP off, accounts are unlimited. The first answer spends the round. Themes count, sent rounds and leagues do not. Only ordinary rounds among the first five starts can pay, including for VIP. See `EXTRA.most` in `lib/extreme-pay.mjs`.

Stripe handles one payment for 30 days, forever or forever with three places for friends. VIP adds unlimited play, a practice calendar, a gold name and a permanent number. No renewal. Money back within 14 days. Deletion ends access. See [VIP](VIP.md).

## Never

Nothing random, nothing that changes a fight, no prize for saying right who will win. Everyone keeps the XP, BP, cards, looks and streaks they have.
