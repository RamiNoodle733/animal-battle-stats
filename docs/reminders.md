# The daily reminder

"Remind me" where One Ton's free rounds end. Extreme Diff invites nobody: neither under a score, nor at the next opponent, nor at the limit. `SCORE_INVITES` in `astro/src/scripts/extreme-diff-remind.js` is the one switch that brings all of that back. Whoever has the reminder on still reads its time there and can turn it off. Before the browser asks for permission, a new subscriber answers a question on the device. Only the choice lasts for this visit. Under 13, only the calendar link appears. Nobody with a reminder is asked again. With permission, one notification a day at the half hour somebody just played (four in the afternoon for whoever plays at night).

| File | What it is |
|---|---|
| `astro/src/scripts/extreme-diff-remind.js` | The button, the calendar's link and the line that says it's on |
| `astro/src/lib/reminder.mjs` | The words in nine languages, the times, and the calendar's entry |
| `astro/public/sw.js` | Shows the notification and opens the game. A browser only gets it with the tap |
| `edge/remind.mjs`, `edge/remind.wrangler.jsonc` | Keeps the addresses and sends, in a Cloudflare Worker of its own (`abs-remind`). The site's Worker passes `/api/remind` on to it |
| `edge/push.mjs` | How a message is locked and signed (RFC 8291 and 8292) |

- Finish any daily game and the day counts. Extreme Diff, Mystery Fighter and Rare Spawn in any language share one number. A qualifying finish tells this device's reminder to skip today and use the shared number tomorrow. Extra and unlimited rounds and the daily gift do not count.
- Whoever locked in a guess about the next day's animal ([next-opponent.md](next-opponent.md)) reads "Were you right?" that day.
  The page leaves the day and the words in the browser's Cache Storage (`abs-next`), and `sw.js` looks there.
- After five in a row without a game it stops and the address is deleted. The next finished day brings it back.
- "Turn it off" deletes the address right away. So does switching it off in the browser, at the next reminder.
- Safari on an iPhone only has notifications for sites on the home screen, and some people say no. They get the calendar:
  a file on an iPhone, an iPad and a Mac, Google Calendar's link everywhere else, nothing inside TikTok and the like.
- The two keys that sign the messages were made by the Worker the first time and only exist in its storage. Without them every
  browser would have to ask its player again, so never delete the `Reminders` object.

Why not from the site's own server: it naps when nobody visits. Cloudflare's alarm rings on time, and it costs nothing: one
call and about four written rows a day for each reminder, of the free plan's 100,000 each.

On the daily score the line about it sits below the coins and the three animals, above the league card. [Our counter](tally.md) tracks `remind_seen`, `remind_tap`, `remind_on`, `remind_no`, `remind_add` and `remind_off`.

With `SCORE_INVITES` on, the first daily or extra score within 24 hours of making an account here (abs:new) puts the reminder above Play again, once.
An existing reminder or calendar entry skips it. The password, home screen and free days offers wait for the next score.

Counted in Google Analytics: `remind_seen`, `remind_tap`, `reminder_on`, `reminder_no` (the browser was told no), `reminder_off`, `reminder_add` (the
calendar), `reminder_open`, and `puzzle_return_reminder` against `puzzle_return`.

## Extreme Diff on the home screen

This comes back with `SCORE_INVITES` too. When an Android browser offers installation, the finished daily score shows “Put it on my home screen” in the reminder’s place.
Only a tap opens the browser’s dialog. Dismiss it and the reminder returns for 30 game days (`abs:home` stores the day under
`no`). A failed prompt brings the reminder back without saving a refusal. In-app and standalone views skip the offer.

Analytics and our counter both get `home_seen` (half the button in view), `home_tap`, `home_add` (accepted), `home_no`
(dismissed) and `home_open` (the app’s start link). Views and opens count once per page. The page removes `from=home`
from the address. If this device finished yesterday, Analytics alone gets `puzzle_return_home` in place of the usual return event.

## Try it here

    npx --yes wrangler@4.172.1 dev --config edge/wrangler.jsonc --config edge/rooms.wrangler.jsonc --config edge/remind.wrangler.jsonc --port 8799 --var ABS_ORIGIN:http://127.0.0.1:9

A real notification reaches a real Chrome from there too: it goes through Google's own push service.
`node --test test/remind.test.js test/push.test.js test/reminder.test.js` checks the rules without Cloudflare.
