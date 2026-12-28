# Seven fights on a game’s tier list

At midnight UTC the next row opens for everyone. A round in progress keeps its original date. The list repeats after 60 days.
Send a different animal within 30 seconds each time. You cannot send the opponent’s own kind. In fights four and seven the pack attacks together, starting at zero. The lone animal finishes one before hitting the next. Each animal gets its own first attack.

A win uses remaining health including armor, rounded to 1 through 99 percent. One percent earns 100 points. Otherwise subtract the percentage from 100. A loss, draw or timeout earns zero. The server checks all seven picks. Four actual picks are needed for pay and the shared streak.

## Updating the cards

After updating the roster or numbers, run `node scripts/build-game-days.mjs feral --keep 9`, replacing 9 with the last open day in this cycle. Omit the flag for a fresh schedule. Keep the generated schedule and the small card fingerprint registry together. Existing account scores stay put.
The builder deals shuffled singles and packs separately. Each needs three winners and a closest win of at most 20% for singles or 12% for packs. It computes the best total using each animal at most once. Yesterday’s answers show each fight separately, so one animal may appear twice.

To add another game, enable `daily` in `data/roblox-animal-games.json` and run the builder with its code. Run `node --test test/game-day.test.js` after any change. The browser workflow checks the page and runs `scripts/game-day.proof.cjs` on a fresh local replica set.
