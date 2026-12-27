# Extreme Diff lifetime record

The last pick saves a round under `abs-rounds` before the fight animation. Four or more animals must have entered. Warm-ups, themed sets and chat games never enter the record. Guests keep the newest 600 rounds on their device. Blocked storage lasts only for the open page. The first visit imports old daily picks and waiting extras during idle time. Old extras had no date, so they use the import day.

After pay answers, the browser posts up to 60 sets of picks to `/api/auth?action=record`. It also sends unpaid extras beyond the tenth. A failed request leaves the rows for another visit to the game or profile. A successful reply removes only the keys in `data.kept` and `data.refused`.

The server fights each round again. A daily score must match the account save. Extras must be from today or the previous 59 days. The unique account, day and slot index allows one daily and 300 extras. Each insert preserves the picks, opponents, grades, winner HP and score in `extreme_rounds`. The record never pays or changes the save. Include rows by `u` in account data requests. Account deletion removes them.

GET returns lifetime totals for the signed-in player, or a public summary with `&username=`. Today's daily picks are private until tomorrow. Each round has seven results including skips. Older daily scores and wins fill gaps once. Unknown losses and health cannot be recovered. An older best extra score may have no known date or round. `deviceRecord()` summarizes only rows still on this device.

Each new row stores `x`, the number of extreme diffs from the replay. From December 28, 2026, GET includes `week: { extreme, place }` for players with at least one this week, otherwise `week: null`. Weeks start Monday at midnight UTC. The first covers days 6 through 12. Place is one plus the number of accounts with more extreme diffs in kept rows. Ties share a place. Another player's answer can stay in the browser for 60 seconds.

`/profile#record` shows the most used animal, with wins breaking ties, and the current daily streak. Guests see their device record and can sign up there. The result link shows the round first and adds the lifetime count when the saved total arrives.

Extra rounds are paid since December 25, 2026, but their fights are kept only since the stats page went live on December 27. The receipts (`RewardClaim`, action `extreme_round`) still say which rounds an account played before. They count as rounds, the page says in one line that their fights are missing, and nothing is made up. `data/record-notes.json` holds what is known about them from somewhere else, by account id, with the reason.

The request that pays for a round also keeps it (`keepPlayed`). `GET /api/auth?action=record-check` answers `{ paid, kept }`: the extra rounds paid in the last two days, and how many of them are on their player's stats page. Both numbers have to be the same. `scripts/kept-address.test.js` looks at that on the live site after every release.
