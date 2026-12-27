# Rooms for You vs. your chat and Rare Spawn

The streamer presses "Open a room" on `/vs-chat` and gets a five-digit code. Viewers open
`animalbattlestats.com/join`, type it and answer from their own phone. Works with any stream, a call or a classroom.

| File | What it is |
|---|---|
| `astro/src/lib/room.mjs` | Everything the pages and a room say to each other, and what each end accepts |
| `astro/src/scripts/room-link.js` | The line from a page to a room: `openRoom`, `roomFromBefore`, `hostRoom`, `joinRoom`. It calls again by itself |
| `astro/src/lib/rare-room.mjs`, `astro/src/scripts/join-rare.js` | The other game a room can play: Rare Spawn |
| `edge/rooms.mjs`, `edge/rooms.wrangler.jsonc` | The rooms, in a Cloudflare Worker of their own (`abs-rooms`). The site's Worker passes `/api/room` on to it |
| `test/rooms.test.js` | The rules of a room, without Cloudflare (part of `npm test`) |
| `scripts/rooms-crowd.mjs` | A crowd of pretend players against a real room: exact count, dropped lines, a streamer who reloads |

The streamer's page runs the match and counts the votes. A room checks what is said, passes it on, and forgets
everything when it closes: when the streamer closes it, 15 minutes after the streamer left, or after an hour in
which nothing happened.

The match itself stays in the streamer's tab (`abs:match` in its session storage), at every step. After a reload the page
offers to continue it: the room is still there with everybody in it, and says again what was answered in this round.
Every match has a number (`NOW.match`), so a phone that was away knows that another one has begun.

## Rare Spawn in a room

`/rare-spawn/chat` opens the same kind of room, and a streamer who goes from one game to the other in the same tab keeps it, with everybody
in it. The room itself knows nothing about it: a question travels as the animal to beat, `rare-shark`, and an answer as `goblin-shark`. Both
ends look the words up in our own names, so nobody can put words on a stream. A phone says as many animals as it likes in one round (each is
a new vote, up to 40), and doesn't tell who was first: that's for the stream.

`/common-spawn/chat` does the same with one board of ten lines: the first person to say an animal gets their name on its line. `?auto` runs
board after board without a click, `&seconds=15` to `120` sets the time, and `window.commonChat(name, text)` takes lines from outside.
`?auto&live` is for a stream whose picture runs seconds behind its chat, like YouTube: the first letters show from the start, a quiet board
never shortens the next one, and a right answer still gets its line until the next board begins, also when the line has turned over by itself.
An answer that was right on the board before is told so in the first 20 seconds, instead of being called wrong.

## Try it here

After `npm run build`, the whole site with real rooms, and no way to reach the live backend:

    npx --yes wrangler@4.172.1 dev --config edge/wrangler.jsonc --config edge/rooms.wrangler.jsonc --port 8799 --var ABS_ORIGIN:http://127.0.0.1:9

Then open http://127.0.0.1:8799/vs-chat, and /join in a second window.

`node --test scripts/rooms-play.test.js` plays it all in a browser against that site, and with
`SITE=https://animalbattlestats.com` on the live one.

## What it costs

Nothing: it runs on Cloudflare's free plan, and when a day's share is used up the rooms stop until midnight UTC. The
pages say so and when they are back. The first thing to run out is the 100,000 rows a day that may be written. Every step
of a match writes one, so a page that never stops (`/vs-chat?auto`) needs about 8,000 a day. It gives its room back when
no phone has joined for almost six hours: an evening's stream goes on without anybody, a forgotten page doesn't. With Twitch connected it opens no room at all: the answers come from the chat.

A very big room runs out of the 100,000 requests a day first. Twenty messages from phones count as one, so 5,000 phones
that all answer use 250 a round: about 380 rounds a day. A quiet phone asks every 45 seconds whether its line still
works, in case Cloudflare counts that too (its pages don't say).

When the whole site's share is gone (100,000 requests a day), Cloudflare answers for us with its error 1027. The pages
read that as well, and they notice a line that stays open while nobody answers on it: the room says something back to
every vote and every step. A match never waits for a room that is gone. The streamer types in what chat says, and
`/vs-chat?auto` plays chat's side too, until it gets a room before one of the next matches.
