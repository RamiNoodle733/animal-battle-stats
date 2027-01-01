# Seven fights on a game’s tier list

The next row opens at midnight, your time. A round in progress keeps its original date. The list repeats after 60 days.
Send a different animal within 30 seconds each time. You cannot send the opponent’s own kind. In some fights (four and seven in FERAL, two, four and seven in Savannah Life and Pixel Savannah) the pack attacks together, starting at zero. The lone animal finishes one before hitting the next, also where its bite hits three at once in the game (`reach`): that came after the days were dealt. Each animal gets its own first attack.

A win uses remaining health including armor, rounded to 1 through 99 percent. One percent earns 100 points. Otherwise subtract the percentage from 100. A loss, draw or timeout earns zero. The server checks all seven picks. Four actual picks are needed for pay and the shared streak.

## Updating the cards

After updating the roster or numbers, run `node scripts/build-game-days.mjs feral --keep open`. It keeps every day that is open somewhere on Earth already, tomorrow’s too once it’s 4 AM in Chicago. A number instead of `open` keeps up to that day. Omit the flag for a fresh schedule. Keep the generated schedule and the small card fingerprint registry together. Existing account scores stay put.
The builder deals shuffled singles and packs separately. Each needs three winners and a close enough best one. `RULES` in the builder says which fights are packs, the first day, fights set by hand and how close: at most 20% for singles and 12% for packs in FERAL, 30% and 20% in Savannah Life, whose few animals would otherwise meet the same opponents every other day. Pixel Savannah has FERAL’s limits. `data/game-clips.json` has the days on which a clip of ours shows an answer: that animal stays out then. A newcomer (`since` on its card) stays out by itself on its first three days, because its clip comes the day it does. An animal that isn’t one of ours (`"photo": false`) is in no daily fight, neither as an opponent nor to pick. It computes the best total using each animal at most once. Yesterday’s answers show each fight separately, so one animal may appear twice.

The list of our clips changes more often than the cards. Before it deals, the builder takes over a newer one: the file after `--clips`, or else the one this computer’s git names (`git config abs.clips <file>`), in the format of `data/game-clips.json`. The newer list joins the old one from the first new day on, the days that stay keep the one they were dealt with. It says how old that list is, and whether a clip shows an answer of a day that stays.

To add another game, enable `daily` in `data/roblox-animal-games.json` and run the builder with its code. Run `node --test test/game-day.test.js` after any change. The browser workflow checks the page and runs `scripts/game-day.proof.cjs` on a fresh local replica set.
