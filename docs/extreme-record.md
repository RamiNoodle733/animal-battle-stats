# Lifetime game records

Open `/profile#record` for the most played game first. A result link such as `/profile?game=rare#record` opens that game. The row scrolls sideways. Only games with a finish or evidence of an earlier best appear. Averages wait for two rounds. The buttons work with Tab, Enter and Space.

## Games other than Extreme Diff

A finished round has a game, a key, the play day and the small set of results needed for the record. The device holds the newest 400 per game under `abs-record-<game>`. Storage failures keep a copy for the open page. Finishing a round or visiting the guest profile loads the code on demand. Sign-in sends waiting answers to `/api/auth?action=game-record` in batches of up to 60. A failed upload stays on this browser for the same account. Only the positions in `kept` and `refused` leave the queue. An empty array prevents importing old games again.

The server takes the account from the signed request. It skips invalid answers and entries larger than 4 KB individually. In `game_rounds` the unique index on account, game and key prevents double counting, including retries and overlaps with payments. The document ID reserves one of 60 slots per game and account per player day. Daily games use the day played. All other games use the upload day for the limit. Extra rows beyond the limit wait on the device for another day. Nothing expires. These records grant no points, levels, items or leaderboard places.

The shared counter in `lib/game-record.mjs` applies these rules.

* One Ton uses its existing run queue and the same server replay for a single finish and a daily import. The account keeps runs, best wins, pounds, most used animal, biggest waste and the nearest loss by opponent HP. Only the owner sees these totals. Each daily run has slot zero in ton_runs. Extras and challenges use separate slots. Three animals are required to earn a daily streak or points. Shorter finishes still count toward personal records.
* Mystery Fighter counts each hidden animal, including each step in a run and a friend's challenge. A miss counts as eight tries. Fewest tries covers finds only. The server checks the animal, arena and tries. Today's daily tries stay out of the public favorite.
* Rare Spawn combines languages. The key includes the language and either the day or the round code. The server deals the questions again and checks names, duplicate answers and points. Skips are empty. The same photo ID joins names across languages when available. The highest scoring animal is the rarest.
* A Way Too Close round has five photos. Missing one uses all six looks and breaks the run. A run can continue into the next round.
* Common Spawn deals the same three boards and judges each name again. Each top ten spot counts once. Other accepted names count toward the favorite. The one-board preview stays out.
* Wrong Size scores the five final scale factors again. Average error is the mean absolute difference from real size as a percentage of real size. A perfect answer earns 100 points.
* Could you beat it? counts a finished list ID once. The first two tiers count as yes. The heaviest comes from the animal list.
* Tournament bracket counts a finished bracket ID once. Watch-only games stay out. The server runs the 15 fights and compares each predicted winner, including the champion. Accuracy uses calls with known outcomes.
* Don't Wake the Lion counts parties the player joined, keyed by room code and game number. Solo practice and spectators stay out. Old paid totals are kept separately from new parties.

The shared daily reward transaction writes replayed Mystery Fighter and Rare Spawn rounds. The bracket transaction also writes its result. Their payment rules stay the same. A second device upload can add an unpaid round but cannot replace a stored result. GET returns totals only. Public GET with `&username=` excludes Way Too Close, Could you beat it? and lion parties, which are marked `own`. They cannot be checked in full. Only the owner sees old device highs without answers, kept in `recordBests` on the account. They never add a round or change a checked score.

Older account days, the most recent answers and finished list IDs fill gaps. Old Rare Spawn days lack a language except for the latest save. A matching day and score counts once. Old list IDs cannot tell us which choices were made. The browser imports finished unsaved daily games, lists, brackets and the last complete zoom round once. Old highs alone have no date. Account deletion removes rows by `u`. If the owner chose a private copy, it includes the rows for 30 days and returns them with the account.

After a site build, run `node scripts/game-record.proof.cjs <local replica set URI ending in -test>` for real HTTP and database checks. Run `node --test scripts/game-record.test.js` for the two phone sizes with local pages or `ORIGIN`.

## Extreme Diff lifetime record

The last pick saves a round under `abs-rounds` before the fight animation. Four or more animals must have entered. Warm-ups, themed sets and chat games never enter the record. Guests keep the newest 600 rounds on their device. Blocked storage lasts only for the open page. The first visit imports old daily picks and waiting extras during idle time. Old extras had no date, so they use the import day.

After pay answers, the browser posts up to 60 sets of picks to `/api/auth?action=record`. It also sends unpaid extras beyond the fifth. A failed request leaves the rows for another visit to the game or profile. A successful reply removes only the keys in `data.kept` and `data.refused`.

The server fights each round again. A daily score must match the account save. Extras must be from today or the previous 59 days. The unique account, day and slot index allows one daily and 300 extras. Each insert preserves the picks, opponents, grades, winner HP and score in `extreme_rounds`. A checked calendar replay uses a negative extra number for each attempt and counts only in the owner's record. The record never pays or changes the save. Include rows by `u` in account data requests. Account deletion removes them.

GET returns lifetime totals for the signed-in player, or a public summary with `&username=`. Today's daily picks are private until tomorrow. Each round has seven results including skips. Older daily scores and wins fill gaps once. Unknown losses and health cannot be recovered. An older best extra score may have no known date or round. `deviceRecord()` summarizes only rows still on this device.

Each new row stores `x`, the number of extreme diffs from the replay. From December 28, 2026, GET includes `week: { extreme, place }` for players with at least one this week, otherwise `week: null`. The week changes on Monday at 08:00 UTC. The first covers days 6 through 12. Place is one plus the number of accounts with more extreme diffs in kept rows. Ties share a place. Another player's answer can stay in the browser for 60 seconds.

`/profile#record` shows the most used animal, with wins breaking ties, and the current daily streak. Guests see their device record and can sign up there. The result link shows the round first and adds the lifetime count when the saved total arrives.

Extra rounds are paid since December 25, 2026, but their fights are kept only since the stats page went live on December 27. The receipts (`RewardClaim`, action `extreme_round`) still say which rounds an account played before. They count as rounds, the page says in one line that their fights are missing, and nothing is made up. `data/record-notes.json` holds what is known about them from somewhere else, by account id, with the reason.

The request that pays for a round also keeps it (`keepPlayed`). `GET /api/auth?action=record-check` answers `{ paid, kept }`: the extra rounds paid in the last two days, and how many of them are on their player's stats page. Both numbers have to be the same. `scripts/kept-address.test.js` looks at that on the live site after every release.
