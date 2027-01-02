# Comments on the Japanese daily round

After the seventh answer on `/ja/rare-spawn`, the game reveals a slot above the shelf and one line under the buttons (`[data-talk]`).
With the result it loads the field, styles, Japanese copy and the newest eight posts. The line shows `line` of the same answer:
of the newest thirty the comment with the most hearts, then the newest, never one with an open report. Without a comment it asks
for today's best answer. A tap leads down to the box, or into the field as long as nobody has written. If nothing loaded, the box
tries again once it comes into view.
A returning player gets the same thread for that local date. More requests up to 30 older posts.
A draft stays in the tab through sign-up. Only Send posts it.

## Add another daily game

Add one prefix and English title to `games` in `lib/game-comments.js`. The suffix is the integer
from `lib/game-day.mjs`. Mount the slot only on that game's finished daily view and pass the
matching prefix to the panel. Use the game's word file and tally names. The current panel reads
`data/rare/abroad/ja/talk.json`. Keep the shared allowlist on the server.

The existing `/api/comments` route serves `?topic=ja-rare-<day>&clock=-540&limit=8`.
The optional clock is the device offset in minutes for a simple GET. POST uses the normal player clock.
A page's opaque `before` cursor includes the timestamp and ID. Shared reads last 20 seconds per server
process. New posts and hearts update them. Deletion, account removal and moderation evict them.
The standalone package already copies `api/`, `lib/` and `data/`, including `data/blocked-ja.json`.
The Party Worker list already includes `edge/tally.mjs`, `counted.mjs` and `quiet-guest.mjs`.

## Review or remove a post

Open [Community comments](/community#comments) and tap **From Japan**. Its count is the number of
visible Japanese game comments created in the last 24 hours, regardless of a player's location.
Authors and staff can confirm **Delete** there or in the daily comment's three-dot menu.
**Report** works for guests. Three distinct unreviewed reports hide a game comment, including guest
reports. The owner's report opens review without voting. The usual review queue offers Keep or Hide.
Hiding or deleting does not refund one of the three daily slots.

Run `node --test test/ja-talk.test.js` offline. After building, run `scripts/ja-talk.test.js` with Node's
test runner in Chromium and with `BROWSER=webkit`. The database proof in `scripts/render/ja-talk.proof.cjs`
requires an empty local replica-set database whose name ends in `-test`. It prints only traffic totals.
